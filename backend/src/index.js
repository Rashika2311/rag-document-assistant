import "dotenv/config";
import express from "express";
import cors from "cors";
import authRoutes from "./routes/auth.js";
import documentRoutes from "./routes/documents.js";
import chatRoutes from "./routes/chat.js";
import { embedTexts } from "./services/embed.js";

const app = express();
app.use(cors({ origin: process.env.FRONTEND_ORIGIN || "http://localhost:3000" }));
app.use(express.json());

app.get("/health", (req, res) => res.json({ ok: true }));
app.use("/auth", authRoutes);
app.use("/documents", documentRoutes);
app.use("/chat", chatRoutes);

// Final error handler: log details, return a safe message.
app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ error: "Something went wrong on our side. Please try again." });
});

const port = process.env.PORT || 4000;
app.listen(port, () => {
  console.log(`API on http://localhost:${port}`);
  // Load the embedding model now so the first upload isn't slow.
  embedTexts(["warm up"]).then(() => console.log("Embedding model ready")).catch((e) => console.error("Embedding warm-up failed:", e.message));
});
