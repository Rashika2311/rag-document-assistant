// Finds a good minSimilarity by testing many thresholds against your eval questions.
// No server or database needed.
// Usage: node src/scripts/tune-threshold.js sample.pdf eval/sample-questions.json
import { readFile, writeFile } from "node:fs/promises";
import { extractPages, chunkPage } from "../services/pdf.js";
import { embedTexts } from "../services/embed.js";
import { LIMITS } from "../config.js";

const [pdfPath, qPath = "eval/questions.json"] = process.argv.slice(2);
if (!pdfPath) {
  console.log("Usage: node src/scripts/tune-threshold.js <file.pdf> [questions.json]");
  process.exit(1);
}

// 1. Prepare the document exactly like the app does
const { pages } = await extractPages(await readFile(pdfPath));
const chunks = pages.flatMap((p) => chunkPage(p.text, p.page));
const questions = JSON.parse(await readFile(qPath, "utf8"));
const { vectors: chunkVecs } = await embedTexts(chunks.map((c) => c.content));
const { vectors: qVecs } = await embedTexts(questions.map((q) => q.q));

// Vectors are normalized, so cosine similarity is a dot product.
const dot = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0);

// 2. For each question: best similarity score, and was the right page in the top results?
const rows = questions.map((q, i) => {
  const ranked = chunks
    .map((c, j) => ({ page: c.page, sim: dot(qVecs[i], chunkVecs[j]) }))
    .sort((a, b) => b.sim - a.sim)
    .slice(0, LIMITS.topK);
  return { ...q, best: ranked[0].sim, topPage: ranked[0].page, hit: q.answerable ? ranked.some((r) => r.page === q.page) : null };
});

console.log("\nPER-QUESTION SCORES (best similarity of any chunk)\n");
for (const r of rows) {
  const tag = r.answerable ? (r.hit ? "answerable   " : "answerable ** page missed") : "NO ANSWER    ";
  console.log(`${r.best.toFixed(2)}  ${tag}  ${r.q}`);
}

const ans = rows.filter((r) => r.answerable);
const un = rows.filter((r) => !r.answerable);
const lowestAns = Math.min(...ans.map((r) => r.best));
const highestUn = un.length ? Math.max(...un.map((r) => r.best)) : 0;
console.log(`\nLowest score among answerable questions:   ${lowestAns.toFixed(2)}`);
console.log(`Highest score among unanswerable questions: ${highestUn.toFixed(2)}`);
console.log(lowestAns > highestUn
  ? "The two groups are fully separable: any threshold between these numbers works."
  : "The groups overlap: no single threshold is perfect. That is normal. The prompt rule is the second defense.");

// 3. Try many thresholds
const results = [];
for (let t = 15; t <= 70; t += 5) {
  const th = t / 100;
  const kept = ans.filter((r) => r.best >= th && r.hit).length;        // answerable questions that still get an answer
  const refused = un.filter((r) => r.best < th).length;                // unanswerable questions correctly refused
  const score = (kept / ans.length + (un.length ? refused / un.length : 1)) / 2;
  results.push({ th, kept, refused, score });
}
const top = Math.max(...results.map((r) => r.score));
const bestRows = results.filter((r) => r.score === top);
const chosen = bestRows[Math.floor(bestRows.length / 2)]; // middle of the best range is the safest choice

let md = `| Threshold | Answerable questions answered | Unanswerable correctly refused | Balanced score |\n|---|---|---|---|\n`;
for (const r of results) {
  md += `| ${r.th.toFixed(2)}${r === chosen ? " **(chosen)**" : ""} | ${r.kept}/${ans.length} | ${r.refused}/${un.length} | ${(r.score * 100).toFixed(0)}% |\n`;
}
console.log("\nTHRESHOLD SWEEP\n\n" + md);
console.log(`Recommended: set  minSimilarity: ${chosen.th.toFixed(2)}  in src/config.js`);
console.log("Higher = safer against made-up answers but may refuse real questions. Lower = the reverse.");

await writeFile("eval/threshold-results.md", `# Threshold tuning\n\nDocument: ${pdfPath}, ${ans.length} answerable and ${un.length} unanswerable questions, top-k = ${LIMITS.topK}.\n\n${md}`).catch(() => {});
console.log("Saved table to eval/threshold-results.md (for your README)");
