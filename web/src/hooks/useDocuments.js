import { useCallback, useEffect, useState } from "react";
import { listDocuments } from "../api/client.js";

export function useDocuments(params = {}) {
  const [documents, setDocuments] = useState([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const paramsKey = JSON.stringify(params);

  const refetch = useCallback(async () => {
    try {
      const result = await listDocuments(JSON.parse(paramsKey));
      setDocuments(result.documents);
      setTotal(result.total);
      setError(null);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [paramsKey]);

  useEffect(() => {
    refetch();
  }, [refetch]);

  return { documents, total, loading, error, refetch };
}
