import { randomUUID } from "crypto";
import { pool } from "../db/pool.js";
import { saveOriginal, removeDocumentFiles } from "./storageService.js";
import * as jobQueue from "./jobQueue.js";

export async function createDocument({ originalName, mimeType, sizeBytes, buffer }) {
  const id = randomUUID();
  const storedPath = await saveOriginal(id, originalName, buffer);

  const { rows } = await pool.query(
    `INSERT INTO documents (id, original_name, stored_path, mime_type, size_bytes, status)
     VALUES ($1, $2, $3, $4, $5, 'uploaded')
     RETURNING id, status`,
    [id, originalName, storedPath, mimeType, sizeBytes]
  );
  const document = rows[0];

  const jobResult = await pool.query(
    `INSERT INTO jobs (document_id, type, status) VALUES ($1, 'ocr', 'queued') RETURNING id`,
    [id]
  );

  return { id: document.id, status: document.status, jobId: jobResult.rows[0].id };
}

export async function listDocuments({ status, docType, limit, offset } = {}) {
  const conditions = [];
  const params = [];

  if (status) {
    params.push(status);
    conditions.push(`status = $${params.length}`);
  }
  if (docType) {
    params.push(docType);
    conditions.push(`doc_type = $${params.length}`);
  }
  const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";

  const limitVal = Math.min(Number(limit) || 50, 200);
  const offsetVal = Number(offset) || 0;

  const listParams = [...params, limitVal, offsetVal];
  const { rows } = await pool.query(
    `SELECT * FROM documents ${where}
     ORDER BY created_at DESC
     LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    listParams
  );

  const { rows: countRows } = await pool.query(
    `SELECT count(*) FROM documents ${where}`,
    params
  );

  return { documents: rows, total: Number(countRows[0].count) };
}

export async function getDocumentById(id) {
  const { rows } = await pool.query("SELECT * FROM documents WHERE id = $1", [id]);
  if (rows.length === 0) return null;

  const [pagesResult, fieldsResult, jobsResult] = await Promise.all([
    pool.query("SELECT * FROM pages WHERE document_id = $1 ORDER BY page_number", [id]),
    pool.query("SELECT * FROM extracted_fields WHERE document_id = $1 ORDER BY field_key", [id]),
    pool.query("SELECT * FROM jobs WHERE document_id = $1 ORDER BY created_at", [id]),
  ]);

  return {
    document: rows[0],
    pages: pagesResult.rows,
    fields: fieldsResult.rows,
    jobs: jobsResult.rows,
  };
}

export async function getDocumentText(id) {
  const { rows } = await pool.query(
    "SELECT id, page_count FROM documents WHERE id = $1",
    [id]
  );
  if (rows.length === 0) return null;

  const { rows: pageRows } = await pool.query(
    "SELECT ocr_text FROM pages WHERE document_id = $1 ORDER BY page_number",
    [id]
  );

  return {
    text: pageRows.map((r) => r.ocr_text || "").join("\n\n"),
    pageCount: rows[0].page_count,
  };
}

export async function getPageImagePath(documentId, pageNumber) {
  const { rows } = await pool.query(
    "SELECT image_path FROM pages WHERE document_id = $1 AND page_number = $2",
    [documentId, pageNumber]
  );
  return rows[0]?.image_path || null;
}

export async function updateField(documentId, fieldKey, { editedValue, isVerified }) {
  const setClauses = ["updated_at = now()"];
  const params = [documentId, fieldKey];

  if (editedValue !== undefined) {
    params.push(editedValue);
    setClauses.push(`edited_value = $${params.length}`);
  }
  if (isVerified !== undefined) {
    params.push(isVerified);
    setClauses.push(`is_verified = $${params.length}`);
  }

  const { rows } = await pool.query(
    `UPDATE extracted_fields SET ${setClauses.join(", ")}
     WHERE document_id = $1 AND field_key = $2
     RETURNING *`,
    params
  );
  return rows[0] || null;
}

// Requeues the pipeline from the ocr stage. Clears `chunks` first — unlike
// `pages`/`extracted_fields`, chunks has no per-document upsert key, so a
// second embed run would otherwise just accumulate duplicate rows next to
// the old ones instead of replacing them.
export async function reprocessDocument(id) {
  const { rows } = await pool.query("SELECT id FROM documents WHERE id = $1", [id]);
  if (rows.length === 0) return null;

  await pool.query("DELETE FROM chunks WHERE document_id = $1", [id]);
  await pool.query(
    `UPDATE documents SET status = 'processing', error = NULL, updated_at = now() WHERE id = $1`,
    [id]
  );

  const jobId = await jobQueue.createJob(id, "ocr");
  return { jobId };
}

export async function deleteDocument(id) {
  const { rows } = await pool.query("DELETE FROM documents WHERE id = $1 RETURNING id", [id]);
  if (rows.length === 0) return false;

  // documents' FK to pages/extracted_fields/chunks/jobs is ON DELETE
  // CASCADE, so the row delete already cleaned up the DB side; only the
  // files on disk are left to remove.
  await removeDocumentFiles(id);
  return true;
}
