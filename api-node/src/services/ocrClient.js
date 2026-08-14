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
