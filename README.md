# Document OCR App

A fully local document OCR + understanding app. Upload a scanned document
(PDF, PNG, JPEG, TIFF, or WEBP) and it gets OCR'd, classified, and its
structured fields extracted — then you can review/correct those fields,
search across every document (keyword + semantic), and ask questions about
one document or the whole corpus with a streamed answer.

No cloud APIs, no API keys. Everything — OCR, the LLM, the vector store —
runs on your machine.

## Architecture

```
React (Vite, :5173) ──/api──► Express API (:5051) ──HTTP──► FastAPI (:8000) ──► Ollama (:11434)
                                    │                             │
                                    │                             ├─ pytesseract (OCR)
                                    │                             ├─ pdf2image (PDF → PNG pages)
                                    │                             └─ LangChain (classify/extract/ask)
                                    │
                                    └──► Postgres + pgvector (:5432, docker, HNSW index)
```

- **`web/`** (React + Vite) — UI only. Talks to `api-node` via the `/api`
  Vite proxy.
- **`api-node/`** (Node + Express) — the only service that touches Postgres
  or the filesystem. Owns uploads, job orchestration, and every database
  read/write.
- **`ocr-service/`** (Python + FastAPI) — stateless compute: OCR, PDF
  splitting, LLM classification/extraction/ask, embeddings. Never touches
  Postgres — `api-node` runs the pgvector queries and hands `ocr-service`
  whatever text/chunks it needs.
- **Postgres** (`pgvector/pgvector:pg16`, docker) — `documents`, `pages`,
  `extracted_fields`, `chunks`, `jobs`.
- **Ollama** (host install) — `llama3.2` for classification/extraction/ask,
  `nomic-embed-text` for embeddings.

An in-process worker inside `api-node` polls the `jobs` table and chains
each document through `ocr → extract → embed`, ending at `status: "ready"`.

## Host prerequisites

```bash
brew install tesseract poppler       # OCR engine + pdftoppm (backs pdf2image)
brew install ollama
ollama serve                          # leave running in its own terminal
ollama pull llama3.2                  # chat model, ~2GB
ollama pull nomic-embed-text          # embedding model, ~270MB
docker compose up -d                  # Postgres + pgvector
```

This was built and tuned on an **M1 Mac with 8GB RAM** — `llama3.2` (3B) and
Tesseract are the deliberately chosen budget for that machine. Don't switch
to a larger model (e.g. `llama3.1:8b`) or a heavier OCR engine expecting it
to "just work faster"; on 8GB it'll be the opposite.

Only the `eng` Tesseract language is assumed. If you need another language,
install its traineddata first (`brew install tesseract-lang` or a manual
`.traineddata` drop into tessdata) before setting `TESSERACT_LANG`.

## Setup

Copy the environment file once, at the repo root — both services read the
same file:

```bash
cp .env.example .env
```

### 1. Postgres

```bash
docker compose up -d
```

Brings up `ocr-postgres` on `localhost:5432`, persisted to the
`ocr_pg_data` Docker volume.

### 2. `api-node` (migrate, then run)

```bash
cd api-node
npm install
npm run migrate   # applies migrations/*.sql, idempotent — safe to re-run
npm run dev       # or: npm start
```

Runs on `http://localhost:5051`. Starts an in-process worker by default
(`WORKER_ENABLED=true`); it can also run standalone via `npm run worker` if
you'd rather split it into its own process.

### 3. `ocr-service`

```bash
cd ocr-service
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
.venv/bin/uvicorn app.main:app --port 8000
```

Runs on `http://localhost:8000`. `GET /health` reports the detected
Tesseract version and whether Ollama is reachable — check this first if
anything upstream seems broken.

### 4. `web`

```bash
cd web
npm install
npm run dev
```

Opens at `http://localhost:5173` (Vite proxies `/api` to `api-node`).

## Using it

1. **Upload** a document — drag-and-drop or click to choose. It's saved to
   `storage/originals/<id>/`, and a job starts chaining it through OCR →
   field extraction → chunk/embed.
2. Watch the **Documents** list for live status
   (`uploaded → ocr_done → extracted → ready`, or `failed`).
3. Open a document to see the **page image** side-by-side with its **OCR
   text** and confidence, review/correct **extracted fields**, and **ask**
   a question scoped to that document.
4. Use **Search** (keyword / semantic / hybrid) or the corpus-wide **ask**
   panel to work across every uploaded document at once.

## Verifying everything works

```bash
docker compose down -v && docker compose up -d && (cd api-node && npm run migrate)
bash scripts/smoke.sh
```

`scripts/smoke.sh` starts `ocr-service`/`api-node` if they aren't already
running, uploads the fixture invoice, waits for it to reach `ready`, and
asserts: the OCR text contains a known string, `invoice_number` was
extracted, search finds the document, and the ask endpoint streams a
non-empty answer. Exits non-zero (and prints which assertion failed) on any
failure.

Fixtures are regenerated from scratch, not committed:

```bash
python3 scripts/make-fixtures.py
```

## API reference

### `api-node` (`:5051`)

| Method | Path | Notes |
|---|---|---|
| GET | `/api/health` | `{ok, db, ocrService, ollama}` |
| POST | `/api/documents` | multipart, field `file`. `201 {id, status, jobId}` |
| GET | `/api/documents` | `?status=&docType=&limit=&offset=` |
| GET | `/api/documents/:id` | `{document, pages, fields, jobs}` |
| DELETE | `/api/documents/:id` | Removes the row and `storage/{originals,pages}/<id>` |
| GET | `/api/documents/:id/text` | `{text, pageCount}` |
| GET | `/api/documents/:id/pages/:n/image` | `image/png` bytes |
| POST | `/api/documents/:id/reprocess` | Requeues from OCR, `{jobId}` |
| GET | `/api/jobs` | `?documentId=` |
| GET | `/api/jobs/:id` | |
| PATCH | `/api/documents/:id/fields/:key` | `{editedValue?, isVerified?}` |
| GET | `/api/search` | `?q=&mode=hybrid\|keyword\|semantic` |
| POST | `/api/documents/:id/ask` | `{question, history?}`, SSE stream, scoped to one document |
| POST | `/api/ask` | `{question, history?}`, SSE stream, whole corpus |

SSE frames: `{"type":"token","token":"..."}` →
`{"type":"sources","sources":[...]}` → `{"type":"done"}` (or
`{"type":"error","error":"..."}`).

### `ocr-service` (`:8000`)

| Method | Path | Notes |
|---|---|---|
| GET | `/health` | `{ok, tesseractVersion, ollamaReachable}` |
| POST | `/pdf/split` | `{pdfPath, outDir, dpi?}` → `{pages:[{pageNumber, imagePath}]}` |
| POST | `/ocr/page` | `{imagePath, lang?, preprocess?}` → `{text, confidence, wordCount}` |
| POST | `/extract/fields` | `{text, docType?}` → `{docType, fields:[...]}` |
| POST | `/chunk` | `{pages, chunkSize?, overlap?}` → `{chunks:[...]}` |
| POST | `/embed` | `{texts:[...]}` → `{embeddings:[[...]], dim}` |
| POST | `/ask` | `{question, contextChunks, history?}`, SSE token stream only |

`ocr-service` never reads or writes Postgres — `api-node` always owns that.

## Troubleshooting

**`tesseract: command not found` / ocr-service health shows no version**
Tesseract isn't installed or isn't on `PATH`. `brew install tesseract`,
then confirm with `tesseract --version`.

**PDF splitting fails / pdf2image errors about poppler**
`pdf2image` shells out to `pdftoppm`, from Poppler. `brew install poppler`,
then confirm with `pdftoppm -v`.

**`ocrService: false` or `ollama: false` from `/api/health`**
- `ocrService: false` — `ocr-service` isn't running, or `OCR_SERVICE_URL`
  in `.env` doesn't match where it's actually listening.
- `ollama: false` — Ollama isn't running (`ollama serve`), or the models
  aren't pulled (`ollama pull llama3.2`, `ollama pull nomic-embed-text`).
  Check reachability directly: `curl http://localhost:11434/api/tags`.

**Port already in use**
| Port | Service | Check |
|---|---|---|
| 5173 | `web` (Vite) | `lsof -i :5173` |
| 5051 | `api-node` | `lsof -i :5051` |
| 8000 | `ocr-service` | `lsof -i :8000` |
| 5432 | Postgres | `lsof -i :5432` — also check for another local Postgres |
| 11434 | Ollama | `lsof -i :11434` |

Kill the conflicting process or change the port in `.env` (and
`docker-compose.yml` for Postgres).

**`db: false` from `/api/health`, or migration fails to connect**
Postgres isn't up (`docker compose up -d`) or `DATABASE_URL` in `.env`
doesn't match `docker-compose.yml`'s `POSTGRES_USER`/`POSTGRES_PASSWORD`/
`POSTGRES_DB`. `api-node` survives Postgres being down or dropping a
connection mid-request — `/api/health` degrades to `db: false` rather than
crashing.

**A document is stuck at `uploaded` and never progresses**
The worker isn't running. It starts automatically with `api-node`
(`WORKER_ENABLED=true` by default) — if you deliberately disabled it, run
it standalone: `cd api-node && npm run worker`.

**A document's `status` is `failed`**
Check `documents.error` (via `GET /api/documents/:id`) and the matching row
in `GET /api/jobs?documentId=<id>` for the real error text. A job retries
automatically up to `JOB_MAX_ATTEMPTS` before the document is marked
`failed`.
