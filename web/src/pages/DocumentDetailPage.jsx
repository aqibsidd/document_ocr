import { useEffect, useState } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import PageViewer from "../components/PageViewer.jsx";
import TextPane from "../components/TextPane.jsx";
import StatusBadge from "../components/StatusBadge.jsx";
import FieldEditor from "../components/FieldEditor.jsx";
import AskPanel from "../components/AskPanel.jsx";
import { getDocument } from "../api/client.js";

export default function DocumentDetailPage() {
  const { id } = useParams();
  const [searchParams] = useSearchParams();
  const pageParam = searchParams.get("page");
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [pageNumber, setPageNumber] = useState(Number(pageParam) || 1);

  useEffect(() => {
    let cancelled = false;
    setData(null);

    async function load() {
      try {
        const result = await getDocument(id);
        if (!cancelled) {
          setData(result);
          setError(null);
        }
      } catch (err) {
        if (!cancelled) setError(err.message);
      }
    }

    load();
    return () => {
      cancelled = true;
    };
  }, [id]);

  // React Router reuses this component instance across /documents/:id
  // navigations (same route, different params), so a fresh mount alone
  // won't re-read ?page= — e.g. clicking a second search result for a
  // different page of the same, or a different, document. Re-sync
  // whenever either the document or the requested page changes.
  useEffect(() => {
    setPageNumber(Number(pageParam) || 1);
  }, [id, pageParam]);

  if (error) {
    return (
      <div className="card">
        <p className="form-error">{error}</p>
      </div>
    );
  }
  if (!data) {
    return (
      <div className="card">
        <p>Loading…</p>
      </div>
    );
  }

  const { document, pages, fields } = data;
  const currentPage = pages.find((p) => p.page_number === pageNumber);

  function handleFieldSaved(savedField) {
    setData((prev) => ({
      ...prev,
      fields: prev.fields.map((f) => (f.field_key === savedField.field_key ? savedField : f)),
    }));
  }

  return (
    <div>
      <div className="card document-detail-header">
        <h2>{document.original_name}</h2>
        <StatusBadge status={document.status} />
      </div>

      {pages.length > 0 ? (
        <div className="document-detail-body">
          <PageViewer
            documentId={id}
            pageNumber={pageNumber}
            pageCount={document.page_count || pages.length}
            onPageChange={setPageNumber}
          />
          <TextPane page={currentPage} />
        </div>
      ) : (
        <div className="card">
          <p>No pages yet — this document hasn&apos;t finished OCR.</p>
        </div>
      )}

      <div className="card field-editor-card">
        <FieldEditor documentId={id} fields={fields} onSaved={handleFieldSaved} />
      </div>

      <div className="card ask-panel-card">
        <AskPanel documentId={id} />
      </div>
    </div>
  );
}
