import "dotenv/config";
import express from "express";
import cors from "cors";
import multer from "multer";
import path from "path";
import fs from "fs/promises";
import { fileURLToPath } from "url";
import { initStore, ingestText, retrieve, ragChatStream, hasStore, listChunks, clearChunks } from "./ragService.js";
import { extractText } from "./fileLoader.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const upload = multer({ dest: path.join(__dirname, "..", "uploads") });

const app = express();
app.use(cors());
app.use(express.json({ limit: "5mb" }));

// --- Health / status ---
app.get("/api/status", async (req, res) => {
  res.json({ ok: true, hasKnowledgeBase: await hasStore() });
});

app.get("/api/chunks", async (req, res) => {
  res.json({ chunks: await listChunks() });
});

// --- Wipe the knowledge base (replaces the old "delete backend/vectorstore/" step) ---
app.delete("/api/chunks", async (req, res) => {
  try {
    const result = await clearChunks();
    res.json({ ok: true, ...result });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message });
  }
});

app.get("/api/debug/retrieve", async (req, res) => {
  try {
    const q = req.query.q;
    if (!q) return res.status(400).json({ error: "pass ?q=your question" });
    const results = await retrieve(q, 4);
    res.json({ query: q, results });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message });
  }
});
// --- Ingest raw text pasted directly ---
app.post("/api/ingest/text", async (req, res) => {
  try {
    const { text, sourceName } = req.body;
    if (!text || !text.trim()) {
      return res.status(400).json({ error: "text is required" });
    }
    const result = await ingestText(text, sourceName || "pasted-text");
    res.json({ ok: true, ...result });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message });
  }
});

// --- Ingest an uploaded file (.txt, .md, .pdf) ---
app.post("/api/ingest/file", upload.single("file"), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: "file is required" });
    const text = await extractText(req.file.path, req.file.originalname);
    const result = await ingestText(text, req.file.originalname);
    res.json({ ok: true, fileName: req.file.originalname, ...result });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message });
  } finally {
    // multer leaves the temp upload on disk indefinitely otherwise
    if (req.file) {
      fs.unlink(req.file.path).catch(() => {});
    }
  }
});

// --- Streaming RAG chat via Server-Sent Events ---
app.post("/api/chat/stream", async (req, res) => {
  const { message, history } = req.body;
  if (!message || !message.trim()) {
    return res.status(400).json({ error: "message is required" });
  }

  // Keep only well-formed turns, and cap how far back we go.
  const safeHistory = Array.isArray(history)
    ? history
        .filter(
          (m) =>
            m &&
            (m.role === "user" || m.role === "assistant") &&
            typeof m.content === "string" &&
            m.content.trim()
        )
        .slice(-6)
    : [];

  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders();

  try {
    const { sources } = await ragChatStream(message, safeHistory, (token) => {
      res.write(`data: ${JSON.stringify({ type: "token", token })}\n\n`);
    });
    res.write(`data: ${JSON.stringify({ type: "sources", sources })}\n\n`);
    res.write(`data: ${JSON.stringify({ type: "done" })}\n\n`);
    res.end();
  } catch (err) {
    console.error(err);
    res.write(`data: ${JSON.stringify({ type: "error", error: err.message })}\n\n`);
    res.end();
  }
});

// Was 5001, which on this machine is also bound (IPv4) by AirDroid — Vite's proxy
// could intermittently resolve there instead of this server. Moved off that port.
const PORT = process.env.PORT || 5051;

initStore().then(() => {
  app.listen(PORT, () => {
    console.log(`RAG chat backend running on http://localhost:${PORT}`);
  });
});
