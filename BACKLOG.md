# BACKLOG — Document OCR App

Ordered. Work **top to bottom**, exactly one unchecked task per iteration.

Rules for editing this file:
- Tick `[x]` **only** after the task's `Verify:` command has actually been run
  and passed. Never tick on the strength of "the code looks right".
- Do not reorder, merge, or split tasks. Do not add tasks except under
  `## Discovered` at the bottom.
- If a task is blocked, leave it unchecked and write why in `PROGRESS.md`.

---

## Phase 0 — Foundation

- [x] **T01 — Restructure the repo skeleton**
  `git mv backend api-node`, `git mv frontend web`, create `ocr-service/`,
  `scripts/`, `storage/{originals,pages,fixtures}` with `.gitkeep`. Delete the
  RAG-specific files `api-node/src/ragService.js` and `api-node/src/fileLoader.js`
  (recoverable from commit `3a1ba9d`). Rewrite `docker-compose.yml` for
  `ocr-postgres` / `ocruser` / `ocrdb` / `ocr_pg_data`. Write the full
  `.env.example` from PROJECT_SPEC §8. Update `web/vite.config.js` proxy target.
  Verify: `test -d api-node/src && test -d web/src && test -d ocr-service && ! test -e backend && docker compose config -q && grep -q OCR_SERVICE_URL .env.example`

- [x] **T02 — Postgres schema + migration runner**
  `api-node/src/db/pool.js`, `migrate.js` (applies `migrations/*.sql` in
  filename order, tracked in a `schema_migrations` table, idempotent), and
  `migrations/001_init.sql` exactly as PROJECT_SPEC §4. Add `pg_trgm`. Add
  `npm run migrate`.
  Verify: `docker compose up -d && cd api-node && npm i && npm run migrate && docker exec ocr-postgres psql -U ocruser -d ocrdb -c "\dt"` shows documents, pages, extracted_fields, chunks, jobs, schema_migrations. Re-running `npm run migrate` must succeed with no changes.

- [x] **T03 — FastAPI service skeleton**
  `ocr-service/` with `requirements.txt` (fastapi, uvicorn, pydantic-settings,
  pytesseract, pdf2image, pillow, langchain, langchain-ollama, httpx, pytest),
  `app/main.py`, `app/core/config.py`, `app/api/routes/health.py`.
  `GET /health` reports Tesseract version and Ollama reachability.
  Verify: `cd ocr-service && python3 -m venv .venv && .venv/bin/pip install -r requirements.txt && .venv/bin/uvicorn app.main:app --port 8000 &` then `curl -s localhost:8000/health` returns `{"ok":true,...}` with a real `tesseractVersion`.

- [x] **T04 — Express skeleton + health**
  Rewrite `api-node/src/server.js` to app-factory + listen only. Add
  `config/env.js` (validates required vars, exits with a clear message if
  missing), `middleware/errorHandler.js`, `utils/logger.js`, `routes/health.js`,
  `services/ocrClient.js`. `GET /api/health` reports db, ocrService, ollama.
  Verify: `curl -s localhost:5051/api/health` returns `{"ok":true,"db":true,"ocrService":true,...}` with the FastAPI service running, and `db:false` (not a crash) when Postgres is stopped.

## Phase 1 — Ingest and OCR

- [x] **T05 — Test fixtures**
  `scripts/make-fixtures.py` renders, with Pillow, a realistic 1-page invoice
  PNG containing the exact strings `INVOICE`, `INV-2026-0042`, `ACME SUPPLIES LTD`
  and `TOTAL 1,284.50`, plus a 2-page PDF (`sample-contract.pdf`) with known
  text on each page. Outputs to `storage/fixtures/`. Every later task's
  `Verify:` step depends on these, so they must be reproducible from scratch.
  Verify: `rm -rf storage/fixtures && python3 scripts/make-fixtures.py && test -f storage/fixtures/sample-invoice.png && test -f storage/fixtures/sample-contract.pdf`

- [x] **T06 — Upload endpoint**
  `middleware/upload.js` (multer, 25 MB cap, MIME allowlist from spec §5),
  `services/storageService.js` (saves to `storage/originals/<docId>/<name>`),
  `services/documentService.js`, `routes/documents.js`. `POST /api/documents`
  inserts a `documents` row (`status='uploaded'`) + a queued `ocr` job, returns
  `201 {id, status, jobId}`. Also implement `GET /api/documents` and
  `GET /api/documents/:id`.
  Verify: `curl -s -F file=@storage/fixtures/sample-invoice.png localhost:5051/api/documents` returns 201 with a UUID; `GET /api/documents` lists it; uploading a `.docx` returns 400.

- [x] **T07 — FastAPI `POST /pdf/split`**
  `services/pdf_split.py` using pdf2image at `PDF_DPI`, writing
  `page-0001.png`… into `outDir`, returning 1-based page numbers in order.
  Verify: `curl -s -X POST localhost:8000/pdf/split -H 'content-type: application/json' -d '{"pdfPath":"<abs>/storage/fixtures/sample-contract.pdf","outDir":"/tmp/split-test"}'` returns 2 pages and both PNGs exist on disk.

- [x] **T08 — FastAPI `POST /ocr/page`**
  `services/ocr_engine.py`: engine interface + Tesseract implementation,
  preprocessing per spec §6, confidence = mean word conf excluding `-1`.
  Verify: `curl -s -X POST localhost:8000/ocr/page -H 'content-type: application/json' -d '{"imagePath":"<abs>/storage/fixtures/sample-invoice.png"}'` returns text containing `INV-2026-0042`, a `confidence` between 1 and 100, and a `wordCount` > 5.

- [x] **T09 — OCR job worker end-to-end**
  `services/jobQueue.js` (claim with `FOR UPDATE SKIP LOCKED`, attempts,
  timings, failure after `JOB_MAX_ATTEMPTS`) and `services/worker.js` running
  the `ocr` stage: split PDFs, OCR each page, insert `pages` rows, set
  `page_count` and `status='ocr_done'`. Add `GET /api/jobs`, `GET /api/jobs/:id`,
  `GET /api/documents/:id/text`, `GET /api/documents/:id/pages/:n/image`.
  Verify: upload `sample-contract.pdf`, poll `GET /api/jobs?documentId=<id>` until the ocr job is `succeeded`, then `GET /api/documents/:id/text` contains both pages' known strings and `page_count` is 2. `GET /api/documents/:id/pages/1/image` returns `content-type: image/png`.

## Phase 2 — LLM extraction

- [x] **T10 — FastAPI `POST /extract/fields`**
  `services/llm.py` (ChatOllama + OllamaEmbeddings factories) and
  `services/chains.py`: classify `docType`, then extract that type's field set
  (spec §6) via a strict JSON parser with one retry. Unfound fields come back
  `value: null, confidence: 0`.
  Verify: `curl -s -X POST localhost:8000/extract/fields -H 'content-type: application/json' -d '{"text":"<the OCR text of sample-invoice>"}'` returns `docType:"invoice"` and a field with key `invoice_number` whose value contains `INV-2026-0042`.

- [x] **T11 — Extract stage in the worker**
  Chain `extract` after `ocr`: upsert `extracted_fields`
  (`ON CONFLICT (document_id, field_key)`), set `documents.doc_type` and
  `status='extracted'`, queue `embed`.
  Verify: upload `sample-invoice.png`, wait for the extract job to succeed, `GET /api/documents/:id` returns `doc_type:"invoice"` and a non-empty `fields` array containing `invoice_number`.

- [x] **T12 — Field review endpoint**
  `PATCH /api/documents/:id/fields/:key` accepting `{editedValue, isVerified}`,
  updating `updated_at`, 404 on unknown key, 400 on empty body.
  Verify: `curl -s -X PATCH localhost:5051/api/documents/<id>/fields/invoice_number -H 'content-type: application/json' -d '{"editedValue":"INV-CORRECTED","isVerified":true}'` returns the updated field, and a subsequent `GET /api/documents/:id` reflects both changes.

## Phase 3 — Search and ask

- [x] **T13 — Chunk + embed pipeline**
  FastAPI `POST /chunk` (RecursiveCharacterTextSplitter, keeps `pageNumber`)
  and `POST /embed` (nomic-embed-text, returns `dim`). Worker `embed` stage
  inserts `chunks` with embeddings and sets `status='ready'`.
  Verify: after upload completes, `docker exec ocr-postgres psql -U ocruser -d ocrdb -c "SELECT count(*) FROM chunks WHERE embedding IS NOT NULL;"` is > 0 and `GET /api/documents/:id` shows `status:"ready"`.

- [x] **T14 — Search endpoint**
  `services/searchService.js`: keyword (`pg_trgm`/`ILIKE` over `pages.ocr_text`),
  semantic (pgvector cosine over `chunks`), and `hybrid` merging both with
  deduplication by `(documentId, pageNumber)`. Returns snippets with the match
  highlighted by offset, plus `matchType`.
  Verify: `curl -s 'localhost:5051/api/search?q=ACME%20SUPPLIES&mode=hybrid'` returns the invoice document; `mode=keyword` and `mode=semantic` both return results; an absurd query returns `{"results":[]}` not an error.

- [x] **T15 — Ask endpoints (SSE)**
  FastAPI `POST /ask` streaming tokens. Node `POST /api/documents/:id/ask`
  (retrieve top-K within that document) and `POST /api/ask` (whole corpus),
  both re-emitting the SSE shape from spec §5 with a `sources` event. Zero
  retrieved chunks must produce a plain "nothing in the corpus covers this"
  answer, never a hallucinated one and never an "I can't read files" reply.
  Verify: `curl -N -X POST localhost:5051/api/documents/<id>/ask -H 'content-type: application/json' -d '{"question":"What is the invoice total?"}'` streams multiple `type:"token"` events, then a `sources` event, then `done`, and the concatenated answer mentions `1,284.50`.

## Phase 4 — React UI

- [x] **T16 — Web shell**
  Add `react-router-dom`. `App.jsx` with routes `/` `/documents` `/documents/:id`
  `/search`, `components/Layout.jsx` (sidebar nav + header),
  `api/client.js` (all fetch wrappers, one error convention),
  `styles/index.css` (dark theme, CSS custom properties, no UI framework).
  Delete the old RAG chat UI from `App.jsx`.
  Verify: `cd web && npm i && npm run build` succeeds with no errors or warnings about missing modules, and `dist/` is produced.

- [x] **T17 — Upload page**
  `Dropzone.jsx` (drag-drop + click, client-side type/size validation matching
  the server), upload progress, then `useJobPolling` showing live per-stage job
  status until `ready`, with a link to the document. Handles and displays 400/502.
  Verify: `npm run build` passes; with all services up, dragging `sample-invoice.png` in the browser reaches `ready` and the document detail link works.

- [x] **T18 — Documents list page**
  Table: name, `StatusBadge`, doc type, pages, created date, actions
  (open, reprocess, delete with confirm). Empty state. Also wire
  `POST /api/documents/:id/reprocess` and `DELETE /api/documents/:id` in the
  API if not already done, deleting `storage/` files on delete.
  Verify: `npm run build` passes; delete removes the row and the files under `storage/originals/<id>` and `storage/pages/<id>`; reprocess returns the document to `processing` then `ready`.

- [x] **T19 — Document detail: page viewer + text pane**
  `PageViewer.jsx` (page image, prev/next, page N of M, zoom fit/100%) beside
  `TextPane.jsx` (that page's OCR text, confidence badge, copy button).
  Verify: `npm run build` passes; for the 2-page contract both pages render their own image and matching text, and the confidence badge shows the stored value.

- [ ] **T20 — Field review panel**
  `FieldEditor.jsx`: every extracted field as an editable row with confidence
  indicator, verify toggle, save via PATCH, dirty-state tracking, "unfound"
  styling for null values, and a save-all action.
  Verify: `npm run build` passes; editing a value and saving persists across a page reload; the verify toggle persists.

- [ ] **T21 — Search page + ask panel**
  `SearchPage.jsx` with mode switch (hybrid/keyword/semantic), result cards
  linking to the exact page, and `AskPanel.jsx` + `useAskStream.js` consuming
  the SSE stream token-by-token with a collapsible sources list. Mount the ask
  panel on the detail page (document-scoped) and the search page (corpus-wide).
  Verify: `npm run build` passes; a search result click opens that document on that page; asking a question renders tokens progressively and then shows sources.

- [ ] **T22 — Smoke test, README, final pass**
  `scripts/smoke.sh` implementing PROJECT_SPEC §11 (exits non-zero on any
  failure, prints each assertion). Rewrite `README.md` for the OCR app:
  architecture diagram, all host prerequisites from §9, setup for all three
  services, endpoint reference, troubleshooting (tesseract/poppler not found,
  Ollama not running, port conflicts). Confirm `.env.example` matches every var
  actually read by both services.
  Verify: `bash scripts/smoke.sh` exits 0 from a clean database (`docker compose down -v && docker compose up -d && npm run migrate` first), and `cd web && npm run build` succeeds.

---

## Discovered

Tasks found necessary during the loop go here, appended, never inserted above.

## Out of scope

Auth/multi-user, cloud storage, PaddleOCR, vision models, handwriting,
Docker images for the app services, CI, table-structure extraction.
Do not start these. Note them here if they come up.
