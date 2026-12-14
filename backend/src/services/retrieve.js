import pgvector from "pgvector";
import { pool } from "../db.js";

// ---------------------------------------------------------------------------
// Three ways to search the chunks of ONE document owned by ONE user:
//   1. vectorSearch  - finds chunks with similar MEANING (embeddings)
//   2. keywordSearch - finds chunks containing the same WORDS (Postgres full-text)
//   3. hybridSearch  - runs both and merges the rankings (Reciprocal Rank Fusion)
//
// Why both? Vectors understand paraphrases ("internet is down" ~ "WAN link timeout")
// but are weak on exact things like error codes, part numbers and names.
// Keywords are the opposite. Together they cover each other's blind spots.
// ---------------------------------------------------------------------------

const CANDIDATES = 20;      // how many results each search contributes before merging
const RRF_K = 60;           // standard constant for Reciprocal Rank Fusion
const MAX_DOC_FREQ = 0.3;   // ignore words that appear in more than 50% of chunks
const IDENTIFIER_MAX_DF = 2; // a code/number found in at most 2 chunks counts as a pinpoint match

// ---- 1. Vector search -----------------------------------------------------
// "<=>" is cosine distance (smaller = more similar), so similarity = 1 - distance.
// The JOIN on documents.user_id makes sure users can only search their own files.
export async function vectorSearch({ userId, documentId, queryVector, k = 5 }) {
  const { rows } = await pool.query(
    `SELECT c.id, c.content, c.page_number,
            1 - (c.embedding <=> $1::vector) AS similarity
     FROM chunks c
     JOIN documents d ON d.id = c.document_id
     WHERE d.id = $2 AND d.user_id = $3
     ORDER BY c.embedding <=> $1::vector
     LIMIT $4`,
    [pgvector.toSql(queryVector), documentId, userId, k]
  );
  return rows.map((r) => ({ ...r, similarity: Number(r.similarity) }));
}
export const searchChunks = vectorSearch; // old name, still used by eval.js

// ---- 2. Keyword search ----------------------------------------------------
// Turn a question into a list of useful search words.
function extractTerms(text) {
  const words = text.toLowerCase().match(/[a-z0-9]+/g) || []; // only letters and digits = safe for tsquery
  return [...new Set(words.filter((w) => w.length > 1))];
}

// Postgres full-text search has no notion of "rare word = more important".
// So we do it ourselves: count in how many chunks each word appears, and drop
// words that are everywhere ("error", "the") or nowhere. What remains are the
// words that actually point at the right chunk, like "3307".
async function usefulTerms(documentId, terms) {
  if (terms.length === 0) return [];
  const { rows } = await pool.query(
    `SELECT t.term, COUNT(c.id)::int AS df,
            (SELECT COUNT(*)::int FROM chunks WHERE document_id = $2) AS total
     FROM unnest($1::text[]) AS t(term)
     LEFT JOIN chunks c ON c.document_id = $2 AND c.tsv @@ to_tsquery('english', t.term)
     GROUP BY t.term`,
    [terms, documentId]
  );
  return rows
    .filter((r) => r.df > 0 && r.df <= Math.max(1, Math.floor(r.total * MAX_DOC_FREQ)))
    .map((r) => ({ term: r.term, df: r.df }));
}

export async function keywordSearch({ userId, documentId, queryVector, queryText, k = 5 }) {
  const terms = await usefulTerms(documentId, extractTerms(queryText));
  if (terms.length === 0) return { rows: [], terms: [] };

  const { rows } = await pool.query(
    `SELECT c.id, c.content, c.page_number,
            1 - (c.embedding <=> $1::vector) AS similarity,
            ts_rank_cd(c.tsv, to_tsquery('english', $2)) AS kw_score
     FROM chunks c
     JOIN documents d ON d.id = c.document_id
     WHERE d.id = $3 AND d.user_id = $4
       AND c.tsv @@ to_tsquery('english', $2)
     ORDER BY kw_score DESC
     LIMIT $5`,
    [pgvector.toSql(queryVector), terms.map((t) => t.term).join(" | "), documentId, userId, k]
  );
  return { rows: rows.map((r) => ({ ...r, similarity: Number(r.similarity) })), terms };
}

// ---- 3. Hybrid search -----------------------------------------------------
// Reciprocal Rank Fusion: a chunk's score is the sum of 1/(60 + rank) over every
// list it appears in. Ranks (1st, 2nd, ...) are used instead of raw scores because
// cosine similarity and keyword rank are on completely different scales.
function fuse(lists, k) {
  const merged = new Map();
  for (const { name, rows } of lists) {
    rows.forEach((row, i) => {
      const entry = merged.get(row.id) ?? { ...row, rrf: 0, via: [] };
      entry.rrf += 1 / (RRF_K + i + 1);
      entry.via.push(name);
      merged.set(row.id, entry);
    });
  }
  return [...merged.values()].sort((a, b) => b.rrf - a.rrf).slice(0, k);
}

// Returns:
//   chunks          the best k chunks after merging
//   bestSimilarity  best cosine similarity of the vector search (used for the "not found" check)
//   identifierHit   true when the question contains a code/number (e.g. "E-3307")
//                   that occurs in only one or two chunks of the document. Vectors are weak at exact codes,
//                   so an exact match is allowed to pass the "not found" check too.
export async function hybridSearch({ userId, documentId, queryVector, queryText, k = 5 }) {
  const vecRows = await vectorSearch({ userId, documentId, queryVector, k: CANDIDATES });
  const kw = await keywordSearch({ userId, documentId, queryVector, queryText, k: CANDIDATES });

  return {
    chunks: fuse([{ name: "meaning", rows: vecRows }, { name: "keyword", rows: kw.rows }], k),
    bestSimilarity: vecRows[0]?.similarity ?? 0,
    identifierHit: kw.terms.some((t) => /\d/.test(t.term) && t.df <= IDENTIFIER_MAX_DF),
    keywordTerms: kw.terms.map((t) => t.term),
  };
}
