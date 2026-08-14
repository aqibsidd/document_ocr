import { useState } from "react";
import { Link } from "react-router-dom";
import Dropzone from "../components/Dropzone.jsx";
import JobStatus from "../components/JobStatus.jsx";
import { uploadDocument } from "../api/client.js";
import { useJobPolling } from "../hooks/useJobPolling.js";

export default function UploadPage() {
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState(null);
  const [documentId, setDocumentId] = useState(null);

  const { jobs, document, error: pollError } = useJobPolling(documentId);

  async function handleFileSelected(file) {
    setUploading(true);
    setUploadError(null);
    try {
      const result = await uploadDocument(file);
      setDocumentId(result.id);
    } catch (err) {
      // uploadDocument's error message already carries the server's
      // {error} text (e.g. a 400 for a rejected MIME type, or a 502 if
      // some upstream dependency is down) via api/client.js's shared
      // convention.
      setUploadError(err.message);
    } finally {
      setUploading(false);
    }
  }

  function handleReset() {
    setDocumentId(null);
    setUploadError(null);
  }

  return (
    <div className="card">
      <h2>Upload a document</h2>

      <Dropzone onFileSelected={handleFileSelected} disabled={uploading || !!documentId} />

      {uploading && <p>Uploading…</p>}
      {uploadError && <p className="form-error">Upload failed: {uploadError}</p>}

      {documentId && (
        <div className="upload-progress">
          <JobStatus jobs={jobs} documentStatus={document?.status} />
          {pollError && <p className="form-error">{pollError}</p>}

          {document?.status === "ready" && (
            <p>
              Done. <Link to={`/documents/${documentId}`}>View document</Link>
            </p>
          )}
          {document?.status === "failed" && (
            <p className="form-error">{document?.error || "Processing failed."}</p>
          )}
          {(document?.status === "ready" || document?.status === "failed") && (
            <button className="btn" onClick={handleReset}>
              Upload another
            </button>
          )}
        </div>
      )}
    </div>
  );
}
