const STATUS_LABELS = {
  uploaded: "Uploaded",
  processing: "Processing",
  ocr_done: "OCR done",
  extracted: "Extracted",
  ready: "Ready",
  failed: "Failed",
};

export default function StatusBadge({ status }) {
  return (
    <span className={`status-badge status-badge-${status}`}>
      {STATUS_LABELS[status] || status}
    </span>
  );
}
