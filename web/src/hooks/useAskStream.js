import { useCallback, useRef, useState } from "react";
import { askStream } from "../api/client.js";

export function useAskStream({ documentId } = {}) {
  const [answer, setAnswer] = useState("");
  const [sources, setSources] = useState([]);
  const [streaming, setStreaming] = useState(false);
  const [error, setError] = useState(null);
  const abortRef = useRef(null);

  const ask = useCallback(
    async (question, history) => {
      // Cut off any prior in-flight stream before starting a new one.
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      setAnswer("");
      setSources([]);
      setError(null);
      setStreaming(true);

      try {
        await askStream(question, {
          documentId,
          history,
          signal: controller.signal,
          onToken: (token) => setAnswer((prev) => prev + token),
          onSources: (s) => setSources(s),
          onError: (message) => setError(message),
        });
      } catch (err) {
        if (err.name !== "AbortError") {
          setError(err.message);
        }
      } finally {
        setStreaming(false);
      }
    },
    [documentId]
  );

  const cancel = useCallback(() => {
    abortRef.current?.abort();
  }, []);

  return { answer, sources, streaming, error, ask, cancel };
}
