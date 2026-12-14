// Measures retrieval quality on a question set. Re-run after changing chunk size, topK or the threshold.
// Usage: node src/scripts/eval.js <documentId> <userId> [eval/questions.json]
import "dotenv/config";
import { readFile } from "node:fs/promises";
import { pool } from "../db.js";
import { embedTexts } from "../services/embed.js";
import { searchChunks } from "../services/retrieve.js";
import { LIMITS } from "../config.js";

const [documentId, userId, file = "eval/questions.json"] = process.argv.slice(2);
if (!documentId || !userId) {
  console.log("Usage: node src/scripts/eval.js <documentId> <userId> [questions.json]");
  process.exit(1);
}
const questions = JSON.parse(await readFile(file, "utf8"));

let hits = 0, answerable = 0, refusedOk = 0, unanswerable = 0;
for (const q of questions) {
  const { vectors: [v] } = await embedTexts([q.q]);
  const top = await searchChunks({ userId: Number(userId), documentId: Number(documentId), queryVector: v, k: LIMITS.topK });
  const best = top[0]?.similarity ?? 0;

  if (q.answerable) {
    answerable++;
    const hit = top.some((c) => c.page_number === q.page);
    if (hit) hits++;
    console.log(`${hit ? "HIT " : "MISS"}  p.${q.page}  best=${best.toFixed(2)}  ${q.q}`);
  } else {
    unanswerable++;
    const refused = best < LIMITS.minSimilarity;
    if (refused) refusedOk++;
    console.log(`${refused ? "OK  " : "FAIL"}  (should refuse) best=${best.toFixed(2)}  ${q.q}`);
  }
}
console.log(`\nRetrieval hit rate:  ${hits}/${answerable}`);
console.log(`Correct refusals:    ${refusedOk}/${unanswerable}  (threshold ${LIMITS.minSimilarity})`);
await pool.end();
