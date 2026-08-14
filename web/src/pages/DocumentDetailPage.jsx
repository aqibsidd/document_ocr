import { useParams } from "react-router-dom";

// Placeholder — the page viewer + text pane are built in T19, the field
// review panel in T20, the ask panel in T21.
export default function DocumentDetailPage() {
  const { id } = useParams();
  return (
    <div className="card">
      <h2>Document {id}</h2>
      <p>Document detail view coming in a later iteration.</p>
    </div>
  );
}
