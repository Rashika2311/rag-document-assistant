import { pool } from "../db.js";
import { LIMITS } from "../config.js";

// Each function checks AND increments in ONE atomic SQL statement.
// "INSERT ... ON CONFLICT DO UPDATE ... WHERE count < limit" means two parallel
// requests can never both slip past the limit (no race condition).

export async function consumeQuestion(userId) {
  // Global cap: protects the shared free API quota from all users combined.
  // Set globalDailyQuestions to 0 to switch it off.
  if (LIMITS.globalDailyQuestions) {
    const total = await pool.query("SELECT COALESCE(SUM(questions),0) AS n FROM daily_usage WHERE day = CURRENT_DATE");
    if (Number(total.rows[0].n) >= LIMITS.globalDailyQuestions)
      return { ok: false, status: 503, error: "Free daily capacity reached. Please try again tomorrow." };
  }

  // Per-user limit. Set questionsPerDay to 0 for unlimited questions
  // (we still count them, so your usage stats stay accurate).
  if (!LIMITS.questionsPerDay) {
    await pool.query(
      `INSERT INTO daily_usage (user_id, day, questions) VALUES ($1, CURRENT_DATE, 1)
       ON CONFLICT (user_id, day) DO UPDATE SET questions = daily_usage.questions + 1`,
      [userId]
    );
    return { ok: true };
  }

  const { rows } = await pool.query(
    `INSERT INTO daily_usage (user_id, day, questions) VALUES ($1, CURRENT_DATE, 1)
     ON CONFLICT (user_id, day) DO UPDATE SET questions = daily_usage.questions + 1
     WHERE daily_usage.questions < $2
     RETURNING questions`,
    [userId, LIMITS.questionsPerDay]
  );
  if (rows.length === 0)
    return { ok: false, status: 429, error: `Daily limit of ${LIMITS.questionsPerDay} questions reached. Try again tomorrow.` };
  return { ok: true };
}

export async function consumeUpload(userId) {
  if (!LIMITS.uploadsPerDay) return { ok: true }; // 0 = unlimited uploads
  const { rows } = await pool.query(
    `INSERT INTO daily_usage (user_id, day, uploads) VALUES ($1, CURRENT_DATE, 1)
     ON CONFLICT (user_id, day) DO UPDATE SET uploads = daily_usage.uploads + 1
     WHERE daily_usage.uploads < $2
     RETURNING uploads`,
    [userId, LIMITS.uploadsPerDay]
  );
  if (rows.length === 0)
    return { ok: false, status: 429, error: `Daily limit of ${LIMITS.uploadsPerDay} uploads reached. Try again tomorrow.` };
  return { ok: true };
}

export async function getUsage(userId) {
  const { rows } = await pool.query(
    "SELECT questions, uploads FROM daily_usage WHERE user_id=$1 AND day=CURRENT_DATE",
    [userId]
  );
  return {
    questions: rows[0]?.questions ?? 0,
    questionLimit: LIMITS.questionsPerDay || null, // null = unlimited (the frontend hides the meter)
    uploads: rows[0]?.uploads ?? 0,
    uploadLimit: LIMITS.uploadsPerDay || null, // null = unlimited (the frontend hides the meter)
  };
}
