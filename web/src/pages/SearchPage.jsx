import { useState } from "react";
import { Link } from "react-router-dom";
import AskPanel from "../components/AskPanel.jsx";
import { search as searchApi } from "../api/client.js";

const MODES = ["hybrid", "keyword", "semantic"];

export default function SearchPage() {
  const [query, setQuery] = useState("");
  const [mode, setMode] = useState("hybrid");
  const [results, setResults] = useState([]);
  const [searched, setSearched] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  async function handleSubmit(e) {
    e.preventDefault();
    const q = query.trim();
    if (!q) return;

    setLoading(true);
    setError(null);
    try {
      const data = await searchApi(q, mode);
      setResults(data.results);
      setSearched(true);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div>
      <div className="card">
        <h2>Search</h2>
        <form onSubmit={handleSubmit} className="search-form">
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search across all documents…"
          />
          <div className="mode-switch">
            {MODES.map((m) => (
              <button
                key={m}
                type="button"
                className={`btn${mode === m ? " btn-primary" : ""}`}
                onClick={() => setMode(m)}
              >
                {m}
              </button>
            ))}
          </div>
          <button className="btn btn-primary" type="submit" disabled={loading || !query.trim()}>
            {loading ? "Searching…" : "Search"}
          </button>
        </form>
        {error && <p className="form-error">{error}</p>}
      </div>

      {searched && (
        <div className="card search-results">
          {results.length === 0 ? (
            <p>No results.</p>
          ) : (
            results.map((r, i) => (
              <Link
                key={i}
                to={`/documents/${r.documentId}?page=${r.pageNumber}`}
                className="search-result-card"
              >
                <div className="search-result-header">
                  <strong>{r.originalName}</strong>
                  <span className="search-result-meta">
                    page {r.pageNumber} · {r.matchType} · {Math.round(r.score * 100)}%
                  </span>
                </div>
                <p className="search-result-snippet">{r.snippet}</p>
              </Link>
            ))
          )}
        </div>
      )}

      <div className="card">
        <AskPanel />
      </div>
    </div>
  );
}
