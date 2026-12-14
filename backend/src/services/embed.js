import { pipeline } from "@huggingface/transformers";

// Free, local embedding model (English). Outputs 384 numbers per text.
// Downloads once on first use, then runs offline. Questions and chunks MUST use the same model.
let extractor;

export async function embedTexts(texts, batchSize = 32) {
  extractor ??= await pipeline("feature-extraction", "Xenova/all-MiniLM-L6-v2");

  const vectors = [];
  for (let i = 0; i < texts.length; i += batchSize) {
    const batch = texts.slice(i, i + batchSize);
    const out = await extractor(batch, { pooling: "mean", normalize: true });
    vectors.push(...out.tolist());
  }
  const tokens = texts.reduce((s, t) => s + Math.ceil(t.length / 4), 0); // rough estimate, for logs only
  return { vectors, tokens };
}
