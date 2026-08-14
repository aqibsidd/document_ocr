import { useState } from "react";
import { Link } from "react-router-dom";
import { useAskStream } from "../hooks/useAskStream.js";

export default function AskPanel({ documentId }) {
  const [question, setQuestion] = useState("");
  const { answer, sources, streaming, error, ask } = useAskStream({ documentId });

  function handleSubmit(e) {
    e.preventDefault();
    const q = question.trim();
    if (!q || streaming) return;
    ask(q);
  }

  return (
    <div className="ask-panel">
      <h3>Ask a question</h3>
      <form onSubmit={handleSubmit} className="ask-form">
        <input
          type="text"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder={documentId ? "Ask about this document…" : "Ask about all documents…"}
          disabled={streaming}
        />
        <button className="btn btn-primary" type="submit" disabled={streaming || !question.trim()}>
          {streaming ? "Asking…" : "Ask"}
        </button>
      </form>

      {error && <p className="form-error">{error}</p>}

      {(answer || streaming) && (
        <div className="ask-answer">
          <p>
            {answer}
            {streaming && <span className="ask-cursor">▌</span>}
          </p>
        </div>
      )}

      {sources.length > 0 && (
        <details className="ask-sources">
          <summary>
            {sources.length} source{sources.length === 1 ? "" : "s"}
          </summary>
          <ul>
            {sources.map((s, i) => (
              <li key={i}>
                <Link to={`/documents/${s.documentId}?page=${s.pageNumber}`}>
                  {s.originalName} (page {s.pageNumber})
                </Link>
                <p className="ask-source-snippet">{s.snippet}</p>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
