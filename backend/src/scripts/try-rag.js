// The whole RAG idea in one file, with NO database and NO server.
// Usage: node src/scripts/try-rag.js sample.pdf "What is the refund policy?"
import "dotenv/config";
import { readFile } from "node:fs/promises";
import { extractPages, chunkPage } from "../services/pdf.js";
import { embedTexts } from "../services/embed.js";
import { answerQuestion } from "../services/llm.js";

const [pdfPath, question] = process.argv.slice(2);
if (!pdfPath || !question) {
  console.log('Usage: node src/scripts/try-rag.js <file.pdf> "<question>"');
  process.exit(1);
}

const { pages } = await extractPages(await readFile(pdfPath));
const chunks = pages.flatMap((p) => chunkPage(p.text, p.page));
console.log(`${pages.length} pages -> ${chunks.length} chunks`);

const { vectors } = await embedTexts(chunks.map((c) => c.content));
const { vectors: [qVec] } = await embedTexts([question]);

// Vectors are normalized, so cosine similarity is just a dot product.
const dot = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0);
const top = chunks
  .map((c, i) => ({ ...c, page_number: c.page, similarity: dot(vectors[i], qVec) }))
  .sort((a, b) => b.similarity - a.similarity)
  .slice(0, 4);

console.log("Top matches:", top.map((s) => `p.${s.page} (${s.similarity.toFixed(2)})`).join(", "));
console.log("\n" + (await answerQuestion({ question, chunks: top })).text);
