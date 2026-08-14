import { useState } from "react";
import { getPageImageUrl } from "../api/client.js";

export default function PageViewer({ documentId, pageNumber, pageCount, onPageChange }) {
  const [zoom, setZoom] = useState("fit"); // "fit" | "100"

  function goPrev() {
    if (pageNumber > 1) onPageChange(pageNumber - 1);
  }
  function goNext() {
    if (pageNumber < pageCount) onPageChange(pageNumber + 1);
  }

  return (
    <div className="page-viewer">
      <div className="page-viewer-controls">
        <button className="btn" onClick={goPrev} disabled={pageNumber <= 1}>
          Prev
        </button>
        <span className="page-viewer-position">
          Page {pageNumber} of {pageCount}
        </span>
        <button className="btn" onClick={goNext} disabled={pageNumber >= pageCount}>
          Next
        </button>
        <div className="zoom-controls">
          <button
            className={`btn${zoom === "fit" ? " btn-primary" : ""}`}
            onClick={() => setZoom("fit")}
          >
            Fit
          </button>
          <button
            className={`btn${zoom === "100" ? " btn-primary" : ""}`}
            onClick={() => setZoom("100")}
          >
            100%
          </button>
        </div>
      </div>
      <div className={`page-viewer-image-wrap zoom-${zoom}`}>
        <img
          key={pageNumber}
          src={getPageImageUrl(documentId, pageNumber)}
          alt={`Page ${pageNumber}`}
          className="page-viewer-image"
        />
      </div>
    </div>
  );
}
