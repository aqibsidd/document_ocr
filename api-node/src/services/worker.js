import fs from "fs/promises";
import path from "path";
import { pool } from "../db/pool.js";
import { env } from "../config/env.js";
import { logger } from "../utils/logger.js";
import { STORAGE_ROOT } from "./storageService.js";
import * as jobQueue from "./jobQueue.js";
import * as ocrClient from "./ocrClient.js";

async function getDocument(documentId) {
  const { rows } = await pool.query("SELECT * FROM documents WHERE id = $1", [documentId]);
  return rows[0] || null;
}

async function setDocumentFields(documentId, fields) {
  const setClauses = ["updated_at = now()"];
  const params = [documentId];
  for (const [key, value] of Object.entries(fields)) {
    params.push(value);
    setClauses.push(`${key} = $${params.length}`);
  }
  await pool.query(
    `UPDATE documents SET ${setClauses.join(", ")} WHERE id = $1`,
    params
  );
}

// The ocr stage: PDFs get split into one PNG per page via ocr-service;
// single-image uploads are treated as a 1-page document. Every page gets
// OCR'd and inserted into `pages`, then the document moves to ocr_done.
async function runOcrStage(job) {
  const document = await getDocument(job.document_id);
  if (!document) {
    throw new Error(`Document ${job.document_id} not found`);
  }

  const pagesDir = path.join(STORAGE_ROOT, "pages", document.id);
  await fs.mkdir(pagesDir, { recursive: true });

  let pageImagePaths;
  if (document.mime_type === "application/pdf") {
    const split = await ocrClient.splitPdf(document.stored_path, pagesDir);
    pageImagePaths = split.pages
      .slice()
      .sort((a, b) => a.pageNumber - b.pageNumber)
      .map((p) => p.imagePath);
  } else {
    // Single-image upload: one page. Copied as-is rather than re-encoded
    // to PNG (no image library in api-node yet) — correct for PNG uploads,
    // best-effort for jpeg/tiff/webp. None of the current fixtures or
    // Verify steps exercise that non-PNG-image path; flagged in PROGRESS.md.
    const destPath = path.join(pagesDir, "page-0001.png");
    await fs.copyFile(document.stored_path, destPath);
    pageImagePaths = [destPath];
  }

  for (let i = 0; i < pageImagePaths.length; i++) {
    const pageNumber = i + 1;
    const imagePath = pageImagePaths[i];
    const ocrResult = await ocrClient.ocrPage(imagePath);

    await pool.query(
      `INSERT INTO pages (document_id, page_number, image_path, ocr_text, ocr_confidence, word_count)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (document_id, page_number) DO UPDATE
         SET image_path = EXCLUDED.image_path,
             ocr_text = EXCLUDED.ocr_text,
             ocr_confidence = EXCLUDED.ocr_confidence,
             word_count = EXCLUDED.word_count`,
      [document.id, pageNumber, imagePath, ocrResult.text, ocrResult.confidence, ocrResult.wordCount]
    );
  }

  await setDocumentFields(document.id, {
    page_count: pageImagePaths.length,
    status: "ocr_done",
  });

  await jobQueue.createJob(document.id, "extract");
}

async function getConcatenatedText(documentId) {
  const { rows } = await pool.query(
    "SELECT ocr_text FROM pages WHERE document_id = $1 ORDER BY page_number",
    [documentId]
  );
  return rows.map((r) => r.ocr_text || "").join("\n\n");
}

// The extract stage: classify + extract fields via ocr-service's LLM
// endpoint, upsert into extracted_fields, move the document to
// doc_type + status='extracted', then queue the embed stage.
async function runExtractStage(job) {
  const document = await getDocument(job.document_id);
  if (!document) {
    throw new Error(`Document ${job.document_id} not found`);
  }

  const text = await getConcatenatedText(document.id);
  const result = await ocrClient.extractFields(text);

  for (const field of result.fields) {
    await pool.query(
      `INSERT INTO extracted_fields (document_id, field_key, field_value, confidence, source_page)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (document_id, field_key) DO UPDATE
         SET field_value = EXCLUDED.field_value,
             confidence = EXCLUDED.confidence,
             source_page = EXCLUDED.source_page,
             updated_at = now()`,
      [document.id, field.key, field.value, field.confidence, field.sourcePage]
    );
  }

  await setDocumentFields(document.id, {
    doc_type: result.docType,
    status: "extracted",
  });

  await jobQueue.createJob(document.id, "embed");
}

function toVectorLiteral(vector) {
  return `[${vector.join(",")}]`;
}

// The embed stage: chunk every page's OCR text, embed each chunk, insert
// into `chunks`, then the document is ready.
async function runEmbedStage(job) {
  const document = await getDocument(job.document_id);
  if (!document) {
    throw new Error(`Document ${job.document_id} not found`);
  }

  const { rows: pageRows } = await pool.query(
    "SELECT page_number, ocr_text FROM pages WHERE document_id = $1 ORDER BY page_number",
    [document.id]
  );
  const pages = pageRows.map((p) => ({ pageNumber: p.page_number, text: p.ocr_text || "" }));

  const { chunks } = await ocrClient.chunkPages(pages);

  if (chunks.length > 0) {
    const { embeddings } = await ocrClient.embedTexts(chunks.map((c) => c.content));

    for (let i = 0; i < chunks.length; i++) {
      const chunk = chunks[i];
      await pool.query(
        `INSERT INTO chunks (document_id, page_number, chunk_index, content, embedding)
         VALUES ($1, $2, $3, $4, $5)`,
        [document.id, chunk.pageNumber, chunk.chunkIndex, chunk.content, toVectorLiteral(embeddings[i])]
      );
    }
  }

  await setDocumentFields(document.id, { status: "ready" });
}

const STAGE_HANDLERS = {
  ocr: runOcrStage,
  extract: runExtractStage,
  embed: runEmbedStage,
};

async function processOnce() {
  for (const type of Object.keys(STAGE_HANDLERS)) {
    const job = await jobQueue.claimNextJob(type);
    if (!job) continue;

    try {
      await STAGE_HANDLERS[type](job);
      await jobQueue.completeJob(job.id);
    } catch (err) {
      logger.error(`Job ${job.id} (${type}) failed:`, err.message);
      const finalStatus = await jobQueue.failJob(job, err.message);
      if (finalStatus === "failed") {
        await setDocumentFields(job.document_id, { status: "failed", error: err.message });
      }
    }
  }
}

let timer = null;

export function startWorker() {
  if (timer) return;
  timer = setInterval(() => {
    processOnce().catch((err) => logger.error("Worker loop error:", err.message));
  }, env.workerPollMs);
  logger.info(`Worker started, polling every ${env.workerPollMs}ms`);
}

export function stopWorker() {
  if (timer) {
    clearInterval(timer);
    timer = null;
  }
}

// `npm run worker` runs this file directly as a standalone process.
const isMain = import.meta.url === `file://${process.argv[1]}`;
if (isMain) {
  startWorker();
}
