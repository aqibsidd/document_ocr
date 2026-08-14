import * as searchService from "../services/searchService.js";
import * as ocrClient from "../services/ocrClient.js";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const NOTHING_IN_CORPUS_ANSWER =
  "There's nothing in the corpus that covers this question.";

function toSourceShape(chunk) {
  return {
    documentId: chunk.documentId,
    originalName: chunk.originalName,
    pageNumber: chunk.pageNumber,
    snippet: chunk.content.length > 200 ? `${chunk.content.slice(0, 200)}…` : chunk.content,
    similarity: chunk.similarity,
  };
}

async function handleAsk(req, res, { documentId }) {
  const { question, history } = req.body || {};
  if (!question || !question.trim()) {
    return res.status(400).json({ error: "question is required" });
  }

  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders();

  const send = (event) => res.write(`data: ${JSON.stringify(event)}\n\n`);

  try {
    const chunks = await searchService.retrieveChunks(question, { documentId });

    if (chunks.length === 0) {
      send({ type: "token", token: NOTHING_IN_CORPUS_ANSWER });
      send({ type: "sources", sources: [] });
      send({ type: "done" });
      return res.end();
    }

    const upstream = await ocrClient.askStream(
      question,
      chunks.map((c) => c.content),
      history
    );

    // Forward FastAPI's SSE "data: ...\n\n" token frames as-is — same
    // {"type":"token","token":...} shape — then append our own
    // sources + done once the upstream token stream ends.
    const reader = upstream.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";

    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      let idx;
      while ((idx = buffer.indexOf("\n\n")) !== -1) {
        res.write(buffer.slice(0, idx + 2));
        buffer = buffer.slice(idx + 2);
      }
    }

    send({ type: "sources", sources: chunks.map(toSourceShape) });
    send({ type: "done" });
    res.end();
  } catch (err) {
    send({ type: "error", error: err.message });
    res.end();
  }
}

export async function askDocument(req, res) {
  if (!UUID_RE.test(req.params.id)) {
    return res.status(404).json({ error: "document not found" });
  }
  await handleAsk(req, res, { documentId: req.params.id });
}

export async function askCorpus(req, res) {
  await handleAsk(req, res, {});
}
