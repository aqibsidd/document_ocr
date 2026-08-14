// The ONLY file in web/ that knows API paths.
const API_BASE = "/api";

// Single error convention: every non-2xx response throws a plain Error
// whose message is the server's {error: "..."} body when present, or a
// generic fallback otherwise. Callers only ever need to catch Error.
async function request(path, options = {}) {
  const res = await fetch(`${API_BASE}${path}`, options);

  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const data = await res.json();
      if (data?.error) message = data.error;
    } catch {
      // body wasn't JSON; keep the generic message
    }
    throw new Error(message);
  }

  if (res.status === 204) return null;

  const contentType = res.headers.get("content-type") || "";
  if (contentType.includes("application/json")) {
    return res.json();
  }
  return res;
}

export async function uploadDocument(file) {
  const form = new FormData();
  form.append("file", file);
  // No content-type header here — the browser sets the multipart
  // boundary itself when the body is a FormData instance.
  return request("/documents", { method: "POST", body: form });
}

export async function listDocuments(params = {}) {
  const qs = new URLSearchParams(
    Object.entries(params).filter(([, v]) => v !== undefined && v !== "")
  ).toString();
  return request(`/documents${qs ? `?${qs}` : ""}`);
}

export async function getDocument(id) {
  return request(`/documents/${id}`);
}

export async function getDocumentText(id) {
  return request(`/documents/${id}/text`);
}

export async function reprocessDocument(id) {
  return request(`/documents/${id}/reprocess`, { method: "POST" });
}

export async function deleteDocument(id) {
  return request(`/documents/${id}`, { method: "DELETE" });
}

export function getPageImageUrl(id, pageNumber) {
  return `${API_BASE}/documents/${id}/pages/${pageNumber}/image`;
}

export async function listJobs(documentId) {
  const qs = documentId ? `?documentId=${documentId}` : "";
  return request(`/jobs${qs}`);
}

export async function getJob(id) {
  return request(`/jobs/${id}`);
}

export async function updateField(documentId, key, body) {
  return request(`/documents/${documentId}/fields/${key}`, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

export async function search(q, mode = "hybrid") {
  const qs = new URLSearchParams({ q, mode }).toString();
  return request(`/search?${qs}`);
}

export async function getHealth() {
  return request("/health");
}

// Streams an SSE ask response frame-by-frame via callbacks, since the
// shared request() helper awaits a full JSON body. Uses fetch + a
// ReadableStream reader rather than EventSource — EventSource can't send
// a POST body, and the question has to go in the body.
export async function askStream(
  question,
  { documentId, history, onToken, onSources, onDone, onError, signal } = {}
) {
  const path = documentId ? `/documents/${documentId}/ask` : "/ask";
  const res = await fetch(`${API_BASE}${path}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ question, history }),
    signal,
  });

  if (!res.ok || !res.body) {
    let message = `Request failed (${res.status})`;
    try {
      const data = await res.json();
      if (data?.error) message = data.error;
    } catch {
      // body wasn't JSON; keep the generic message
    }
    throw new Error(message);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    let idx;
    while ((idx = buffer.indexOf("\n\n")) !== -1) {
      const frame = buffer.slice(0, idx).trim();
      buffer = buffer.slice(idx + 2);
      if (!frame.startsWith("data: ")) continue;

      const evt = JSON.parse(frame.slice(6));
      if (evt.type === "token") onToken?.(evt.token);
      else if (evt.type === "sources") onSources?.(evt.sources);
      else if (evt.type === "done") onDone?.();
      else if (evt.type === "error") onError?.(evt.error);
    }
  }
}
