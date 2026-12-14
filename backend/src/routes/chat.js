import { Router } from "express";
import { z } from "zod";
import { pool } from "../db.js";
import { requireAuth } from "../middleware/auth.js";
import { consumeQuestion, getUsage } from "../middleware/usageLimit.js";
import { embedTexts } from "../services/embed.js";
import { hybridSearch } from "../services/retrieve.js";
import { answerQuestion, rewriteQuestion, isRateLimit } from "../services/llm.js";
import { LIMITS, PRICES, NOT_FOUND, costUsd } from "../config.js";

const router = Router();
const body = z.object({
  documentId: z.number().int(),
  conversationId: z.number().int().nullish(),
  question: z.string().trim().min(2).max(LIMITS.maxQuestionChars),
});

router.get("/usage", requireAuth, async (req, res) => res.json(await getUsage(req.userId)));

router.post("/", requireAuth, async (req, res) => {
  const parsed = body.safeParse(req.body);
  if (!parsed.success)
    return res.status(400).json({ error: `Ask a question between 2 and ${LIMITS.maxQuestionChars} characters.` });
  const { documentId, question } = parsed.data;
  let conversationId = parsed.data.conversationId ?? null;

  // 1. Ownership check: the document must be yours and ready.
  const doc = await pool.query("SELECT status FROM documents WHERE id=$1 AND user_id=$2", [documentId, req.userId]);
  if (!doc.rows[0]) return res.status(404).json({ error: "Document not found" });
  if (doc.rows[0].status !== "ready") return res.status(409).json({ error: "This document is still processing." });

  // 2. Usage limits, checked BEFORE any model is called.
  const quota = await consumeQuestion(req.userId);
  if (!quota.ok) return res.status(quota.status).json({ error: quota.error });

  // 3. Conversation + recent history.
  if (conversationId) {
    const own = await pool.query("SELECT 1 FROM conversations WHERE id=$1 AND user_id=$2 AND document_id=$3",
      [conversationId, req.userId, documentId]);
    if (!own.rows[0]) conversationId = null;
  }
  if (!conversationId) {
    const c = await pool.query("INSERT INTO conversations (user_id, document_id) VALUES ($1,$2) RETURNING id",
      [req.userId, documentId]);
    conversationId = c.rows[0].id;
  }
  const hist = await pool.query(
    "SELECT role, content FROM messages WHERE conversation_id=$1 ORDER BY id DESC LIMIT $2",
    [conversationId, LIMITS.historyMessages]
  );
  const history = hist.rows.reverse();
  while (history[0]?.role === "assistant") history.shift(); // history must start with a user turn

  try {
    // 4. Rewrite follow-ups, embed, retrieve.
    const rewrite = await rewriteQuestion(question, history);
    const { vectors: [qVec] } = await embedTexts([rewrite.text]);
    // Hybrid search = meaning (vectors) + exact words (keywords), merged.
    const found = await hybridSearch({
      userId: req.userId, documentId, queryVector: qVec, queryText: rewrite.text, k: LIMITS.topK,
    });
    const chunks = found.chunks;

    let answer = NOT_FOUND, sources = [], inTok = 0, outTok = 0;

    // DEFENSE 1: relevance check. If nothing relevant was found, skip the LLM entirely.
    // Passes when the best vector similarity is high enough, OR when the question contains
    // an exact code/number (like "E-3307") that really appears in the document.
    const relevant = chunks.length > 0 && (found.bestSimilarity >= LIMITS.minSimilarity || found.identifierHit);
    if (relevant) {
      const r = await answerQuestion({ question: rewrite.text, chunks, history });
      answer = r.text.trim() || NOT_FOUND;
      inTok = r.inputTokens; outTok = r.outputTokens;

      // DEFENSE 2: validate citations against the pages we actually retrieved.
      const allowed = new Set(chunks.map((c) => c.page_number));
      const cited = [...answer.matchAll(/\[p\.(\d+)\]/g)].map((m) => Number(m[1]));
      answer = answer.replace(/\s?\[p\.(\d+)\]/g, (m, p) => (allowed.has(Number(p)) ? m : ""));
      const citedPages = new Set(cited.filter((p) => allowed.has(p)));

      sources = chunks
        .filter((c) => citedPages.has(c.page_number))
        .map((c) => ({ page: c.page_number, snippet: c.content.slice(0, 240), similarity: Number(c.similarity.toFixed(2)), foundBy: c.via }));
    }

    // 5. Hypothetical cost accounting.
    const cost = costUsd(PRICES.answer, inTok, outTok) + costUsd(PRICES.cheap, rewrite.inputTokens, rewrite.outputTokens);

    await pool.query("INSERT INTO messages (conversation_id, role, content) VALUES ($1,'user',$2)", [conversationId, question]);
    const saved = await pool.query(
      `INSERT INTO messages (conversation_id, role, content, sources, input_tokens, output_tokens, cost_usd)
       VALUES ($1,'assistant',$2,$3,$4,$5,$6) RETURNING id`,
      [conversationId, answer, JSON.stringify(sources), inTok + rewrite.inputTokens, outTok + rewrite.outputTokens, cost]
    );
    await pool.query("UPDATE daily_usage SET cost_usd = cost_usd + $2 WHERE user_id=$1 AND day=CURRENT_DATE", [req.userId, cost]);

    res.json({ conversationId, messageId: saved.rows[0].id, answer, sources, usage: await getUsage(req.userId) });
  } catch (e) {
    // Give the question back if the AI call failed, so users don't lose quota to our errors.
    await pool.query("UPDATE daily_usage SET questions = GREATEST(questions - 1, 0) WHERE user_id=$1 AND day=CURRENT_DATE", [req.userId]);
    if (isRateLimit(e))
      return res.status(503).json({ error: "The free AI quota is busy right now. Try again in a minute." });
    throw e;
  }
});

// Thumbs up / down
router.post("/feedback", requireAuth, async (req, res) => {
  const { messageId, value } = req.body ?? {};
  if (!Number.isInteger(messageId) || ![1, -1].includes(value)) return res.status(400).json({ error: "Invalid feedback" });
  await pool.query(
    `UPDATE messages SET feedback=$2
     WHERE id=$1 AND conversation_id IN (SELECT id FROM conversations WHERE user_id=$3)`,
    [messageId, value, req.userId]
  );
  res.json({ ok: true });
});

export default router;
