import { useCallback, useRef, useState } from "react";

// Keep this allowlist and size cap in sync with
// api-node/src/middleware/upload.js (ALLOWED_MIME_TYPES) and MAX_UPLOAD_MB
// in .env — there's no shared module between web/ and api-node/, so a
// mismatch here would only surface as a confusing server-side 400.
const ALLOWED_MIME_TYPES = [
  "application/pdf",
  "image/png",
  "image/jpeg",
  "image/tiff",
  "image/webp",
];
const MAX_UPLOAD_MB = 25;

export default function Dropzone({ onFileSelected, disabled }) {
  const [isDragging, setIsDragging] = useState(false);
  const [validationError, setValidationError] = useState(null);
  const inputRef = useRef(null);

  const validate = useCallback((file) => {
    if (!file) return "No file selected.";
    if (!ALLOWED_MIME_TYPES.includes(file.type)) {
      return `Unsupported file type: ${file.type || "unknown"}. Allowed: PDF, PNG, JPEG, TIFF, WEBP.`;
    }
    if (file.size > MAX_UPLOAD_MB * 1024 * 1024) {
      return `File is too large (max ${MAX_UPLOAD_MB}MB).`;
    }
    return null;
  }, []);

  const handleFiles = useCallback(
    (fileList) => {
      const file = fileList?.[0];
      const validationMessage = validate(file);
      if (validationMessage) {
        setValidationError(validationMessage);
        return;
      }
      setValidationError(null);
      onFileSelected(file);
    },
    [validate, onFileSelected]
  );

  function handleDrop(e) {
    e.preventDefault();
    setIsDragging(false);
    if (disabled) return;
    handleFiles(e.dataTransfer.files);
  }

  function handleDragOver(e) {
    e.preventDefault();
    if (!disabled) setIsDragging(true);
  }

  function handleDragLeave() {
    setIsDragging(false);
  }

  function handleClick() {
    if (!disabled) inputRef.current?.click();
  }

  function handleKeyDown(e) {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      handleClick();
    }
  }

  function handleInputChange(e) {
    handleFiles(e.target.files);
    e.target.value = "";
  }

  return (
    <div>
      <div
        className={`dropzone${isDragging ? " dragging" : ""}${disabled ? " disabled" : ""}`}
        onDrop={handleDrop}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onClick={handleClick}
        onKeyDown={handleKeyDown}
        role="button"
        tabIndex={0}
      >
        <p>Drag and drop a document here, or click to choose a file.</p>
        <p className="dropzone-hint">
          PDF, PNG, JPEG, TIFF, or WEBP — up to {MAX_UPLOAD_MB}MB.
        </p>
        <input
          ref={inputRef}
          type="file"
          accept={ALLOWED_MIME_TYPES.join(",")}
          onChange={handleInputChange}
          style={{ display: "none" }}
        />
      </div>
      {validationError && <p className="form-error">{validationError}</p>}
    </div>
  );
}
