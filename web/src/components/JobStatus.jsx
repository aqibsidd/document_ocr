const STAGE_ORDER = ["ocr", "extract", "embed"];
const STAGE_LABELS = { ocr: "OCR", extract: "Extract", embed: "Embed" };

// Live per-stage status pills, driven by useJobPolling's `jobs` array.
// A stage with no job row yet (hasn't been queued) shows as "pending".
export default function JobStatus({ jobs, documentStatus }) {
  const jobsByType = Object.fromEntries(jobs.map((j) => [j.type, j]));

  return (
    <div className="job-status">
      {STAGE_ORDER.map((stage) => {
        const job = jobsByType[stage];
        const status = job ? job.status : "pending";
        return (
          <div key={stage} className={`job-stage job-stage-${status}`}>
            <span className="job-stage-label">{STAGE_LABELS[stage]}</span>
            <span className="job-stage-value">{status}</span>
          </div>
        );
      })}
      {documentStatus && (
        <div className="job-status-overall">
          Document status: <strong>{documentStatus}</strong>
        </div>
      )}
    </div>
  );
}
