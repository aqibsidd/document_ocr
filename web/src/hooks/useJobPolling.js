import { useEffect, useRef, useState } from "react";
import { getDocument, listJobs } from "../api/client.js";

const POLL_INTERVAL_MS = 2000;
const TERMINAL_DOCUMENT_STATUSES = ["ready", "failed"];

// Polls jobs + the document itself for `documentId` until the document
// reaches a terminal status (ready/failed). Keeps polling through
// transient errors rather than giving up.
export function useJobPolling(documentId) {
  const [jobs, setJobs] = useState([]);
  const [document, setDocument] = useState(null);
  const [error, setError] = useState(null);
  const timerRef = useRef(null);

  useEffect(() => {
    if (!documentId) {
      setJobs([]);
      setDocument(null);
      setError(null);
      return undefined;
    }

    let cancelled = false;

    async function poll() {
      try {
        const [jobsRes, docRes] = await Promise.all([
          listJobs(documentId),
          getDocument(documentId),
        ]);
        if (cancelled) return;

        setJobs(jobsRes.jobs);
        setDocument(docRes.document);
        setError(null);

        if (!TERMINAL_DOCUMENT_STATUSES.includes(docRes.document.status)) {
          timerRef.current = setTimeout(poll, POLL_INTERVAL_MS);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err.message);
          timerRef.current = setTimeout(poll, POLL_INTERVAL_MS);
        }
      }
    }

    poll();

    return () => {
      cancelled = true;
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [documentId]);

  return { jobs, document, error };
}
