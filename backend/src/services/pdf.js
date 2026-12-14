import { getDocumentProxy, extractText } from "unpdf";

// Reads a PDF page by page so we never lose page numbers.
export async function extractPages(buffer) {
  const pdf = await getDocumentProxy(new Uint8Array(buffer));
  const { totalPages, text } = await extractText(pdf, { mergePages: false });
  // text[0] is page 1
  return { totalPages, pages: text.map((t, i) => ({ page: i + 1, text: t.replace(/\s+/g, " ").trim() })) };
}

// Splits ONE page into overlapping pieces. Overlap stops a sentence from being cut in half.
export function chunkPage(text, page, size = 800, overlap = 100) {
  const chunks = [];
  for (let start = 0; start < text.length; start += size - overlap) {
    const piece = text.slice(start, start + size).trim();
    if (piece.length > 30) chunks.push({ page, content: piece });
    if (start + size >= text.length) break;
  }
  return chunks;
}
