// Compares VECTOR-ONLY search with HYBRID search on a real document and question set.
// It loads the PDF into the database under a temporary test user, runs every question
// both ways, prints the results, then deletes the test data. No server needed.
//
// Usage: node src/scripts/compare-search.js sample-manual.pdf eval/manual-questions.json
import "dotenv/config";
import crypto from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import pgvector from "pgvector";
import { pool } from "../db.js";
import { extractPages, chunkPage } from "../services/pdf.js";
import { embedTexts } from "../services/embed.js";
import { vectorSearch, hybridSearch } from "../services/retrieve.js";
import { LIMITS } from "../config.js";

const [pdfPath, qPath = "eval/questions.json"] = process.argv.slice(2);
if (!pdfPath) {
  console.log("Usage: node src/scripts/compare-search.js <file.pdf> [questions.json]");
  process.exit(1);
}
const K = LIMITS.topK;

const buffer = await readFile(pdfPath);
const questions = JSON.parse(await readFile(qPath, "utf8"));
const { pages } = await extractPages(buffer);
const chunks = pages.flatMap((p) => chunkPage(p.text, p.page));
console.log(`${pages.length} pages -> ${chunks.length} chunks, ${questions.length} questions, top-${K}\n`);

const { vectors } = await embedTexts(chunks.map((c) => c.content));
const { vectors: qVecs } = await embedTexts(questions.map((q) => q.q));

// --- temporary test user + document -----------------------------------------
const email = "eval-bot@local.test";
const { rows: [user] } = await pool.query(
  `INSERT INTO users (email, password_hash) VALUES ($1, 'not-a-real-hash')
   ON CONFLICT (email) DO UPDATE SET email = EXCLUDED.email RETURNING id`, [email]);
await pool.query("DELETE FROM documents WHERE user_id = $1", [user.id]);
const { rows: [doc] } = await pool.query(
  `INSERT INTO documents (user_id, filename, file_hash, status, page_count)
   VALUES ($1, $2, $3, 'ready', $4) RETURNING id`,
  [user.id, pdfPath, crypto.createHash("sha256").update(buffer).digest("hex"), pages.length]);
for (let i = 0; i < chunks.length; i++) {
  await pool.query(
    "INSERT INTO chunks (document_id, page_number, chunk_index, content, embedding) VALUES ($1,$2,$3,$4,$5::vector)",
    [doc.id, chunks[i].page, i, chunks[i].content, pgvector.toSql(vectors[i])]);
}

try {
  const rankOf = (list, page) => { const i = list.findIndex((c) => c.page_number === page); return i < 0 ? null : i + 1; };
  const show = (r) => (r === null ? "-" : String(r));
  const rows = [];

  console.log("rank of the correct page:  V = vector only,  H = hybrid   ('-' = not in top results)\n");
  console.log(" V  H   gate(V/H)  question");
  for (const [i, q] of questions.entries()) {
    const args = { userId: user.id, documentId: doc.id, queryVector: qVecs[i] };
    const vec = await vectorSearch({ ...args, k: K });
    const hyb = await hybridSearch({ ...args, queryText: q.q, k: K });

    // "not found" check: vector-only uses similarity alone; hybrid also accepts an exact code/number match
    const gateV = (vec[0]?.similarity ?? 0) >= LIMITS.minSimilarity;
    const gateH = hyb.bestSimilarity >= LIMITS.minSimilarity || hyb.identifierHit;
    const rv = q.answerable ? rankOf(vec, q.page) : null;
    const rh = q.answerable ? rankOf(hyb.chunks, q.page) : null;
    rows.push({ ...q, rv, rh, gateV, gateH });

    let note = "";
    if (q.answerable) {
      if ((rh ?? 99) < (rv ?? 99)) note = "  <-- hybrid better";
      else if ((rh ?? 99) > (rv ?? 99)) note = "  <-- hybrid WORSE";
    } else if (gateV !== gateH) note = gateH ? "  <-- hybrid let it through" : "  <-- hybrid refused";
    const left = q.answerable ? ` ${show(rv).padStart(1)}  ${show(rh).padStart(1)}  ` : " .  .  ";
    console.log(`${left}   ${gateV ? "pass" : "stop"}/${gateH ? "pass" : "stop"}  ${q.q}${note}`);
  }

  // --- summary --------------------------------------------------------------
  const ans = rows.filter((r) => r.answerable), un = rows.filter((r) => !r.answerable);
  const pct = (n, d) => `${n}/${d} (${Math.round((100 * n) / d)}%)`;
  const hit1 = (k) => ans.filter((r) => r[k] === 1).length;
  const hitK = (k) => ans.filter((r) => r[k] !== null).length;
  const mrr = (k) => (ans.reduce((s, r) => s + (r[k] ? 1 / r[k] : 0), 0) / ans.length).toFixed(2);
  const answered = (k, g) => ans.filter((r) => r[k] !== null && r[g]).length;
  const refused = (g) => un.filter((r) => !r[g]).length;

  const md =
`| Metric | Vector only | Hybrid |
|---|---|---|
| Correct page ranked 1st (Hit@1) | ${pct(hit1("rv"), ans.length)} | ${pct(hit1("rh"), ans.length)} |
| Correct page in top ${K} (Hit@${K}) | ${pct(hitK("rv"), ans.length)} | ${pct(hitK("rh"), ans.length)} |
| Mean reciprocal rank (MRR, max 1.00) | ${mrr("rv")} | ${mrr("rh")} |
| Real questions that reach the LLM with the right page | ${pct(answered("rv", "gateV"), ans.length)} | ${pct(answered("rh", "gateH"), ans.length)} |
| Unanswerable questions correctly refused | ${pct(refused("gateV"), un.length)} | ${pct(refused("gateH"), un.length)} |
`;
  console.log(`\nRESULTS (minSimilarity = ${LIMITS.minSimilarity})\n\n${md}`);
  await writeFile("eval/hybrid-results.md",
    `# Vector vs hybrid search\n\nDocument: ${pdfPath} (${pages.length} pages, ${chunks.length} chunks). ${ans.length} answerable and ${un.length} unanswerable questions.\n\n${md}`
  ).catch(() => {});
  console.log("Saved to eval/hybrid-results.md (paste it into your README)");
} finally {
  await pool.query("DELETE FROM users WHERE email = $1", [email]); // cascades: removes test doc and chunks
  await pool.end();
}
