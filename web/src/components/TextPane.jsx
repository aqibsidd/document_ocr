import { useState } from "react";

function confidenceTier(confidence) {
  if (confidence >= 80) return "high";
  if (confidence >= 50) return "mid";
  return "low";
}

export default function TextPane({ page }) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    if (!page?.ocr_text) return;
    try {
      await navigator.clipboard.writeText(page.ocr_text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard API can be unavailable (e.g. non-HTTPS context) — the
      // button just silently doesn't confirm in that case.
    }
  }

  if (!page) {
    return (
      <div className="text-pane">
        <p>No OCR text for this page.</p>
      </div>
    );
  }

  const confidence = page.ocr_confidence != null ? Math.round(page.ocr_confidence) : null;

  return (
    <div className="text-pane">
      <div className="text-pane-header">
        {confidence != null && (
          <span className={`confidence-badge confidence-${confidenceTier(confidence)}`}>
            Confidence: {confidence}%
          </span>
        )}
        <button className="btn" onClick={handleCopy}>
          {copied ? "Copied!" : "Copy text"}
        </button>
      </div>
      <pre className="text-pane-content">{page.ocr_text}</pre>
    </div>
  );
}
