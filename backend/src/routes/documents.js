import { Router } from "express";
import multer from "multer";
import crypto from "node:crypto";
import pgvector from "pgvector";
import { pool } from "../db.js";
import { requireAuth } from "../middleware/auth.js";
import { consumeUpload } from "../middleware/usageLimit.js";
import { extractPages, chunkPage } from "../services/pdf.js";
import { embedTexts } from "../services/embed.js";
import { LIMITS } from "../config.js";

const router = Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: LIMITS.maxFileBytes } });

// Upload a PDF
router.post("/", requireAuth, (req, res, next) => {
  upload.single("file")(req, res, (err) => {
    if (err?.code === "LIMIT_FILE_SIZE")
      return res.status(413).json({ error: `File is too large (max ${LIMITS.maxFileBytes / 1024 / 1024} MB).` });
    if (err) return next(err);
    next();
  });
}, async (req, res) => {
  if (!req.file) return res.status(400).json({ error: "Choose a PDF file." });

  // A real PDF starts with "%PDF", whatever the filename says.
  if (req.file.buffer.subarray(0, 4).toString() !== "%PDF")
    return res.status(400).json({ error: "That file is not a valid PDF." });

  const hash = crypto.createHash("sha256").update(req.file.buffer).digest("hex");

  // Same file already uploaded? Reuse it and skip all processing.
  const existing = await pool.query("SELECT id, status FROM documents WHERE user_id=$1 AND file_hash=$2", [req.userId, hash]);
  if (existing.rows[0]) {
    if (existing.rows[0].status !== "failed")
      return res.json({ id: existing.rows[0].id, status: existing.rows[0].status, duplicate: true });
    await pool.query("DELETE FROM documents WHERE id=$1", [existing.rows[0].id]); // retry a failed one
  }

  const quota = await consumeUpload(req.userId);
  if (!quota.ok) return res.status(quota.status).json({ error: quota.error });

  const { rows } = await pool.query(
    "INSERT INTO documents (user_id, filename, file_hash) VALUES ($1,$2,$3) RETURNING id",
    [req.userId, req.file.originalname, hash]
  );
  const docId = rows[0].id;
  res.status(202).json({ id: docId, status: "processing" });

  // Runs after the response is sent. The frontend polls until status is "ready".
  // (Later upgrade: a job queue such as BullMQ so jobs survive restarts.)
  processDocument(docId, req.file.buffer).catch(async (err) => {
    console.error("processDocument failed:", err);
    await pool.query("UPDATE documents SET status='failed', error=$2 WHERE id=$1", [docId, err.message]);
  });
});

async function processDocument(docId, buffer) {
  const { totalPages, pages } = await extractPages(buffer);
  if (totalPages > LIMITS.maxPages) throw new Error(`Too many pages (max ${LIMITS.maxPages}).`);

  // Pages with almost no text are usually scanned images.
  const textPages = pages.filter((p) => p.text.length > 50);
  if (textPages.length < totalPages * 0.3)
    throw new Error("This looks like a scanned PDF with no selectable text. OCR is not supported yet.");

  const chunks = textPages.flatMap((p) => chunkPage(p.text, p.page));
  const { vectors } = await embedTexts(chunks.map((c) => c.content));

  // Transaction: the document is either fully stored or not at all.
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    for (let i = 0; i < chunks.length; i++) {
      await client.query(
        "INSERT INTO chunks (document_id, page_number, chunk_index, content, embedding) VALUES ($1,$2,$3,$4,$5::vector)",
        [docId, chunks[i].page, i, chunks[i].content, pgvector.toSql(vectors[i])]
      );
    }
    await client.query("UPDATE documents SET status='ready', page_count=$2 WHERE id=$1", [docId, totalPages]);
    await client.query("COMMIT");
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  } finally {
    client.release();
  }
}

// List my documents
router.get("/", requireAuth, async (req, res) => {
  const { rows } = await pool.query(
    "SELECT id, filename, status, page_count, error, created_at FROM documents WHERE user_id=$1 ORDER BY created_at DESC",
    [req.userId]
  );
  res.json(rows);
});

// One document + its latest conversation (for the chat page)
router.get("/:id", requireAuth, async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) return res.status(400).json({ error: "Invalid id" });

  const doc = await pool.query(
    "SELECT id, filename, status, page_count FROM documents WHERE id=$1 AND user_id=$2", [id, req.userId]);
  if (!doc.rows[0]) return res.status(404).json({ error: "Document not found" });

  const conv = await pool.query(
    "SELECT id FROM conversations WHERE document_id=$1 AND user_id=$2 ORDER BY id DESC LIMIT 1", [id, req.userId]);
  let messages = [];
  if (conv.rows[0]) {
    const m = await pool.query(
      "SELECT id, role, content, sources, feedback FROM messages WHERE conversation_id=$1 ORDER BY id", [conv.rows[0].id]);
    messages = m.rows;
  }
  res.json({ document: doc.rows[0], conversationId: conv.rows[0]?.id ?? null, messages });
});

// Delete a document (chunks and conversations are removed by ON DELETE CASCADE)
router.delete("/:id", requireAuth, async (req, res) => {
  await pool.query("DELETE FROM documents WHERE id=$1 AND user_id=$2", [Number(req.params.id), req.userId]);
  res.json({ ok: true });
});

export default router;
