import { pool } from "../db/pool.js";
import { env } from "../config/env.js";
import * as ocrClient from "./ocrClient.js";

const RESULT_LIMIT = 20;
const SNIPPET_CONTEXT_CHARS = 80;
const SNIPPET_FALLBACK_CHARS = 160;
// Below this cosine similarity, a "semantic" hit is treated as noise
// rather than a real match — otherwise pgvector always returns *some*
// nearest rows even for a query unrelated to anything indexed. Empirically
// tuned against nomic-embed-text on this fixture: genuinely relevant
// queries scored 0.57-0.67, unrelated/absurd ones scored 0.33-0.48 — 0.5
// sits in that gap.
const MIN_SEMANTIC_SCORE = 0.5;

function buildSnippet(text, query) {
  if (!text) {
    return { snippet: "", matchOffset: null, matchLength: null };
  }

  const idx = text.toLowerCase().indexOf(query.toLowerCase());
  if (idx === -1) {
    const snippet =
      text.length > SNIPPET_FALLBACK_CHARS ? `${text.slice(0, SNIPPET_FALLBACK_CHARS)}…` : text;
    return { snippet, matchOffset: null, matchLength: null };
  }

  const start = Math.max(0, idx - SNIPPET_CONTEXT_CHARS);
  const end = Math.min(text.length, idx + query.length + SNIPPET_CONTEXT_CHARS);
  const prefix = start > 0 ? "…" : "";
  const suffix = end < text.length ? "…" : "";

  return {
    snippet: `${prefix}${text.slice(start, end)}${suffix}`,
    matchOffset: idx - start + prefix.length,
    matchLength: query.length,
  };
}

export async function keywordSearch(q) {
  const { rows } = await pool.query(
    `SELECT d.id AS document_id, d.original_name, p.page_number, p.ocr_text,
            similarity(p.ocr_text, $1) AS score
     FROM pages p
     JOIN documents d ON d.id = p.document_id
     WHERE p.ocr_text ILIKE '%' || $1 || '%'
     ORDER BY score DESC
     LIMIT $2`,
    [q, RESULT_LIMIT]
  );

  return rows.map((r) => {
    const { snippet, matchOffset, matchLength } = buildSnippet(r.ocr_text, q);
    return {
      documentId: r.document_id,
      originalName: r.original_name,
      pageNumber: r.page_number,
      snippet,
      matchOffset,
      matchLength,
      score: Number(r.score),
      matchType: "keyword",
    };
  });
}

export async function semanticSearch(q) {
  const { embeddings } = await ocrClient.embedTexts([q]);
  const vectorLiteral = `[${embeddings[0].join(",")}]`;

  const { rows } = await pool.query(
    `SELECT c.document_id, c.page_number, c.content, d.original_name,
            1 - (c.embedding <=> $1::vector) AS score
     FROM chunks c
     JOIN documents d ON d.id = c.document_id
     ORDER BY c.embedding <=> $1::vector
     LIMIT $2`,
    [vectorLiteral, RESULT_LIMIT]
  );

  return rows
    .filter((r) => Number(r.score) >= MIN_SEMANTIC_SCORE)
    .map((r) => {
      const { snippet, matchOffset, matchLength } = buildSnippet(r.content, q);
      return {
        documentId: r.document_id,
        originalName: r.original_name,
        pageNumber: r.page_number,
        snippet,
        matchOffset,
        matchLength,
        score: Number(r.score),
        matchType: "semantic",
      };
    });
}

// Merge both legs, deduplicating by (documentId, pageNumber). A page that
// matched both ways gets the higher score and matchType: "hybrid".
export async function hybridSearch(q) {
  const [keywordResults, semanticResults] = await Promise.all([
    keywordSearch(q),
    semanticSearch(q),
  ]);

  const merged = new Map();
  for (const r of keywordResults) {
    merged.set(`${r.documentId}:${r.pageNumber}`, r);
  }
  for (const r of semanticResults) {
    const key = `${r.documentId}:${r.pageNumber}`;
    const existing = merged.get(key);
    if (existing) {
      merged.set(key, {
        ...existing,
        score: Math.max(existing.score, r.score),
        matchType: "hybrid",
      });
    } else {
      merged.set(key, r);
    }
  }

  return Array.from(merged.values())
    .sort((a, b) => b.score - a.score)
    .slice(0, RESULT_LIMIT);
}

export async function search(q, mode = "hybrid") {
  if (mode === "keyword") return keywordSearch(q);
  if (mode === "semantic") return semanticSearch(q);
  return hybridSearch(q);
}

// For RAG retrieval (the ask endpoints): top-K chunks by cosine
// similarity, optionally scoped to one document, using the same
// MIN_SEMANTIC_SCORE cutoff as semanticSearch so an unrelated question
// correctly retrieves nothing rather than pgvector's always-present
// nearest-neighbor noise.
export async function retrieveChunks(query, { documentId, topK } = {}) {
  const { embeddings } = await ocrClient.embedTexts([query]);
  const vectorLiteral = `[${embeddings[0].join(",")}]`;

  const params = [vectorLiteral];
  const conditions = [];
  if (documentId) {
    params.push(documentId);
    conditions.push(`c.document_id = $${params.length}`);
  }
  const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";

  params.push(topK || env.retrieveTopK);
  const { rows } = await pool.query(
    `SELECT c.document_id, c.page_number, c.content, d.original_name,
            1 - (c.embedding <=> $1::vector) AS score
     FROM chunks c
     JOIN documents d ON d.id = c.document_id
     ${where}
     ORDER BY c.embedding <=> $1::vector
     LIMIT $${params.length}`,
    params
  );

  return rows
    .filter((r) => Number(r.score) >= MIN_SEMANTIC_SCORE)
    .map((r) => ({
      documentId: r.document_id,
      originalName: r.original_name,
      pageNumber: r.page_number,
      content: r.content,
      similarity: Number(r.score),
    }));
}
