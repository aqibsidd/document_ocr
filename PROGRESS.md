# PROGRESS — loop journal

Append-only. Newest entry at the **bottom**. One entry per iteration.

This file is how each iteration talks to the next one. Assume the next
iteration remembers nothing and has read only `PROJECT_SPEC.md`,
`BACKLOG.md` and this file. Write for that reader.

Entry format — copy it exactly:

```
## Iteration <n> — <TASK ID> — <done | failed | blocked>
- Did: <what changed, which files>
- Verified: <the exact command run> -> <the actual result>
- Commit: <short sha>
- Next: <the next unchecked task ID, and anything the next iteration must know>
```

If a task failed, say what the error actually was, not that it "didn't work".
The next iteration needs the error text to avoid repeating the attempt.

---

## Iteration 0 — setup — done
- Did: Audited the existing RAG chat app. Initialised git (the project was not
  a repo). Wrote `.gitignore`, `PROJECT_SPEC.md`, `BACKLOG.md`, this file, and
  `RALPH_PROMPT.md`. Installed the `ralph-loop` plugin.
- Verified: `git log --oneline` -> `3a1ba9d` holds the complete working RAG app
  as a rollback point. `claude plugin install ralph-loop@claude-plugins-official`
  -> installed, user scope.
- Commit: 3a1ba9d (pre-pivot snapshot), 1bec92d (this scaffold)
- Next: T01. Nothing exists yet for the OCR app — T01 is a pure restructuring
  task and touches no application logic.

### Host prerequisites — all verified present, do not re-install

| Tool | Version | Note |
|---|---|---|
| tesseract | 5.5.3 (leptonica 1.87.0) | `/opt/homebrew/bin/tesseract`, langs: `eng`, `osd`, `snum` |
| pdftoppm (poppler) | 26.08.0 | `/opt/homebrew/bin/pdftoppm`, backs pdf2image |
| ollama | installed | `llama3.2:latest` (2.0 GB) and `nomic-embed-text:latest` (274 MB) both pulled |
| docker | running | container is still the **old** `rag-postgres`; T01 replaces it with `ocr-postgres` |

Only `eng` traineddata is installed. `TESSERACT_LANG` must default to `eng`;
do not reference other languages without installing them first.

At T01, `docker compose down` the old `rag-postgres` before bringing up
`ocr-postgres`, or port 5432 will already be bound.

### Carried-over knowledge from the old RAG app (do not re-learn these)

- **Port 5051, not 5001.** On this machine AirDroid binds 5001 on IPv4 and
  Vite's proxy intermittently resolved there instead of the API.
- **HNSW, not IVFFlat.** IVFFlat trains centroids at index-build time, so
  building it on an empty table gives a degenerate index: with the default
  `ivfflat.probes = 1`, similarity queries returned *zero* rows even when
  matching rows existed. HNSW needs no training and has good recall from the
  first row.
- **The old `.env.example` was broken** — it omitted `DATABASE_URL` (which the
  code required) and said `PORT=5001` while the server used 5051. The new
  `.env.example` must list every variable both services actually read.
- **`pdf-parse` is not OCR.** The old `fileLoader.js` only pulled an existing
  text layer, so scanned documents produced empty strings. That is the whole
  reason this project exists; pdf2image + Tesseract replaces it.
- **Guard the LLM against "I can't access files".** The old system prompt had
  to explicitly tell the model that retrieved excerpts *are* the user's file
  content, or it refused with an access excuse. Keep that framing in
  `chains.py` and in the ask prompt.
- **De-duplicate retrieved chunks by content**, and over-fetch `k * 2` before
  trimming to `k` — re-ingesting a document under a different name otherwise
  crowds out distinct chunks with identical text.
