import { useState } from "react";
import { Link } from "react-router-dom";
import StatusBadge from "../components/StatusBadge.jsx";
import { useDocuments } from "../hooks/useDocuments.js";
import { deleteDocument, reprocessDocument } from "../api/client.js";

function formatDate(iso) {
  return new Date(iso).toLocaleString();
}

export default function DocumentsPage() {
  const { documents, loading, error, refetch } = useDocuments();
  const [actionError, setActionError] = useState(null);
  const [confirmingId, setConfirmingId] = useState(null);

  async function handleReprocess(id) {
    setActionError(null);
    try {
      await reprocessDocument(id);
      refetch();
    } catch (err) {
      setActionError(err.message);
    }
  }

  async function handleDelete(id) {
    setActionError(null);
    try {
      await deleteDocument(id);
      setConfirmingId(null);
      refetch();
    } catch (err) {
      setActionError(err.message);
    }
  }

  if (loading) {
    return (
      <div className="card">
        <p>Loading…</p>
      </div>
    );
  }

  return (
    <div className="card">
      <h2>Documents</h2>
      {error && <p className="form-error">{error}</p>}
      {actionError && <p className="form-error">{actionError}</p>}

      {documents.length === 0 ? (
        <p>
          No documents yet. <Link to="/">Upload one</Link>.
        </p>
      ) : (
        <table>
          <thead>
            <tr>
              <th>Name</th>
              <th>Status</th>
              <th>Type</th>
              <th>Pages</th>
              <th>Created</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {documents.map((doc) => (
              <tr key={doc.id}>
                <td>{doc.original_name}</td>
                <td>
                  <StatusBadge status={doc.status} />
                </td>
                <td>{doc.doc_type || "—"}</td>
                <td>{doc.page_count}</td>
                <td>{formatDate(doc.created_at)}</td>
                <td className="actions-cell">
                  <Link className="btn" to={`/documents/${doc.id}`}>
                    Open
                  </Link>
                  <button className="btn" onClick={() => handleReprocess(doc.id)}>
                    Reprocess
                  </button>
                  {confirmingId === doc.id ? (
                    <>
                      <button className="btn btn-danger" onClick={() => handleDelete(doc.id)}>
                        Confirm delete
                      </button>
                      <button className="btn" onClick={() => setConfirmingId(null)}>
                        Cancel
                      </button>
                    </>
                  ) : (
                    <button className="btn btn-danger" onClick={() => setConfirmingId(doc.id)}>
                      Delete
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
