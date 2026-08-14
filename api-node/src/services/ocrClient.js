// The ONLY file in api-node that knows OCR_SERVICE_URL.
import { env } from "../config/env.js";

const BASE_URL = env.ocrServiceUrl;

async function requestJson(path, options = {}, timeoutMs = 5000) {
  const res = await fetch(`${BASE_URL}${path}`, {
    ...options,
    signal: AbortSignal.timeout(timeoutMs),
  });
  const data = await res.json().catch(() => null);
  return { ok: res.ok, status: res.status, data };
}

export async function getHealth() {
  try {
    const { ok, data } = await requestJson("/health", {}, 3000);
    if (!ok || !data) return { reachable: false };
    return { reachable: true, ...data };
  } catch {
    return { reachable: false };
  }
}

export async function splitPdf(pdfPath, outDir) {
  const { ok, status, data } = await requestJson(
    "/pdf/split",
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ pdfPath, outDir }),
    },
    60000
  );
  if (!ok) {
    throw new Error(`ocr-service /pdf/split failed (${status}): ${JSON.stringify(data)}`);
  }
  return data; // { pages: [{ pageNumber, imagePath }] }
}

export async function ocrPage(imagePath) {
  const { ok, status, data } = await requestJson(
    "/ocr/page",
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ imagePath }),
    },
    60000
  );
  if (!ok) {
    throw new Error(`ocr-service /ocr/page failed (${status}): ${JSON.stringify(data)}`);
  }
  return data; // { text, confidence, wordCount }
}

// LLM calls (classify + extract) can take ~20s+ on the local 3B model;
// give this a generous timeout.
export async function extractFields(text, docType) {
  const body = { text };
  if (docType) body.docType = docType;

  const { ok, status, data } = await requestJson(
    "/extract/fields",
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    },
    120000
  );
  if (!ok) {
    throw new Error(`ocr-service /extract/fields failed (${status}): ${JSON.stringify(data)}`);
  }
  return data; // { docType, fields: [{ key, value, confidence, sourcePage }] }
}

export async function chunkPages(pages, { chunkSize, overlap } = {}) {
  const body = { pages };
  if (chunkSize !== undefined) body.chunkSize = chunkSize;
  if (overlap !== undefined) body.overlap = overlap;

  const { ok, status, data } = await requestJson(
    "/chunk",
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    },
    30000
  );
  if (!ok) {
    throw new Error(`ocr-service /chunk failed (${status}): ${JSON.stringify(data)}`);
  }
  return data; // { chunks: [{ pageNumber, chunkIndex, content }] }
}

export async function embedTexts(texts) {
  const { ok, status, data } = await requestJson(
    "/embed",
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ texts }),
    },
    60000
  );
  if (!ok) {
    throw new Error(`ocr-service /embed failed (${status}): ${JSON.stringify(data)}`);
  }
  return data; // { embeddings: [[...]], dim }
}

// Returns the raw streaming Response so the caller can forward its SSE
// body frame-by-frame. Not routed through requestJson, which awaits the
// full body as JSON.
export async function askStream(question, contextChunks, history) {
  const res = await fetch(`${BASE_URL}/ask`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ question, contextChunks, history }),
    signal: AbortSignal.timeout(180000),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`ocr-service /ask failed (${res.status}): ${text}`);
  }
  return res;
}
