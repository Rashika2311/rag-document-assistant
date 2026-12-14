import { Router } from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { pool } from "../db.js";

const router = Router();
const creds = z.object({ email: z.string().email(), password: z.string().min(8) });
const sign = (userId) => jwt.sign({ userId }, process.env.JWT_SECRET, { expiresIn: "7d" });

// Slows down password guessing: 20 attempts per 15 minutes per IP.
const limiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 20, standardHeaders: true, legacyHeaders: false });

router.post("/register", limiter, async (req, res) => {
  const parsed = creds.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Enter a valid email and a password of at least 8 characters." });

  const hash = await bcrypt.hash(parsed.data.password, 10);
  try {
    const { rows } = await pool.query(
      "INSERT INTO users (email, password_hash) VALUES ($1, $2) RETURNING id",
      [parsed.data.email.toLowerCase(), hash]
    );
    res.status(201).json({ token: sign(rows[0].id) });
  } catch (e) {
    if (e.code === "23505") return res.status(409).json({ error: "That email is already registered." });
    throw e;
  }
});

router.post("/login", limiter, async (req, res) => {
  const parsed = creds.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Enter a valid email and password." });

  const { rows } = await pool.query("SELECT id, password_hash FROM users WHERE email = $1", [
    parsed.data.email.toLowerCase(),
  ]);
  const ok = rows[0] && (await bcrypt.compare(parsed.data.password, rows[0].password_hash));
  if (!ok) return res.status(401).json({ error: "Wrong email or password." });
  res.json({ token: sign(rows[0].id) });
});

export default router;
