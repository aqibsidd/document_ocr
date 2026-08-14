# PROJECT SPEC — Document OCR App

**This file is the contract. It is the single source of truth for the loop.**
Do not redesign anything here mid-loop. If a task cannot be done as specified,
record the conflict in `PROGRESS.md` under `## Blocked` and stop — do not
silently invent a different design.

---

## 1. What the app does

A fully local document OCR + understanding app:

1. User uploads a scanned document (PNG/JPG/TIFF/PDF).
2. PDFs are rasterised to per-page PNGs; images are used as-is.
3. Each page is OCR'd to text with Tesseract (confidence captured).
4. An LLM (Llama 3.2 via Ollama, orchestrated with LangChain) classifies the
   document type and extracts structured fields from the OCR text.
5. Text is chunked + embedded into pgvector.
6. The React UI lets the user: watch job progress, view page image side-by-side
   with its OCR text, review/correct extracted fields, search across all
   documents (keyword + semantic), and ask questions about a document or the
   whole corpus with streamed answers.

No cloud APIs. No API keys. Everything runs locally.

## 2. Stack and ports

| Service | Tech | Port | Role |
|---|---|---|---|
| `web/` | React 18, Vite, React Router 6 | 5173 | UI only. Talks to Node via `/api` (Vite proxy). |
| `api-node/` | Node 20, Express 4 | 5051 | HTTP gateway. Uploads, file storage, **all** Postgres I/O, job orchestration. |
| `ocr-service/` | Python 3.11, FastAPI, uvicorn | 8000 | Stateless compute. Tesseract OCR, pdf2image, LangChain + Ollama. |
| postgres | `pgvector/pgvector:pg16` (docker) | 5432 | `documents`, `pages`, `extracted_fields`, `chunks`, `jobs`. |
| ollama | host install | 11434 | `llama3.2`, `nomic-embed-text`. |

```
React :5173 ──/api──> Express :5051 ──HTTP──> FastAPI :8000 ──> Ollama :11434
                          │
                          └──> Postgres :5432 (pgvector)
```

### 2.1 The one architectural rule that must not be broken

**`ocr-service` is stateless and never touches Postgres.** It receives paths or
text in a request body and returns JSON. Node owns every read and write to the
database and every file on disk.

Consequences to respect:
- Embeddings: FastAPI `/embed` *returns vectors*; Node writes them to `chunks`.
- Ask/RAG: Node runs the pgvector similarity query, then POSTs the retrieved
  chunks to FastAPI `/ask` for generation.
- FastAPI has no `pg` dependency in `requirements.txt`. Ever.

Why: it keeps every FastAPI endpoint independently testable with a single
`curl`, which is what makes each backlog task verifiable in isolation.

## 3. Folder structure (target)

```
rag-chat-app/                     # repo root — keep this directory name
├── docker-compose.yml
├── .env.example                  # every var used by both services
├── .gitignore
├── README.md
├── PROJECT_SPEC.md               # this file
├── BACKLOG.md                    # the task queue
├── PROGRESS.md                   # the loop journal
├── RALPH_PROMPT.md               # the fixed loop prompt
├── scripts/
│   ├── make-fixtures.py          # generates test documents
│   └── smoke.sh                  # full end-to-end verification
├── storage/                      # gitignored
│   ├── originals/<docId>/<filename>
│   ├── pages/<docId>/page-0001.png
│   └── fixtures/
├── api-node/
│   ├── package.json
│   ├── src/
│   │   ├── server.js             # express app + listen only
│   │   ├── config/env.js         # reads + validates process.env
│   │   ├── db/
│   │   │   ├── pool.js
│   │   │   ├── migrate.js        # runs migrations/*.sql in order
│   │   │   └── migrations/001_init.sql
│   │   ├── routes/               # thin: validate -> controller
│   │   │   ├── index.js  health.js  documents.js  jobs.js
│   │   │   ├── fields.js  search.js  ask.js
│   │   ├── controllers/          # request/response shaping
│   │   ├── services/             # business logic, no req/res objects
│   │   │   ├── documentService.js  storageService.js
│   │   │   ├── ocrClient.js      # the ONLY file that knows FastAPI's URL
│   │   │   ├── jobQueue.js  worker.js  searchService.js
│   │   ├── middleware/
│   │   │   ├── upload.js  errorHandler.js  validate.js
│   │   └── utils/logger.js
│   └── tests/
├── ocr-service/
│   ├── requirements.txt
│   ├── app/
│   │   ├── main.py               # FastAPI app + router include only
│   │   ├── core/config.py        # pydantic-settings
│   │   ├── api/routes/
│   │   │   ├── health.py  ocr.py  pdf.py  extract.py  embed.py  ask.py
│   │   ├── schemas/              # pydantic request/response models
│   │   └── services/
│   │       ├── ocr_engine.py     # pytesseract wrapper
│   │       ├── pdf_split.py      # pdf2image wrapper
│   │       ├── llm.py            # ChatOllama + OllamaEmbeddings factories
│   │       └── chains.py         # LangChain extraction/answer chains
│   └── tests/
└── web/
    ├── package.json  vite.config.js  index.html
    └── src/
        ├── main.jsx  App.jsx
        ├── api/client.js         # the ONLY file that knows API paths
        ├── pages/{UploadPage,DocumentsPage,DocumentDetailPage,SearchPage}.jsx
        ├── components/{Dropzone,JobStatus,PageViewer,TextPane,
        │               FieldEditor,StatusBadge,AskPanel,Layout}.jsx
        ├── hooks/{useDocuments,useJobPolling,useAskStream}.js
        └── styles/index.css
```

`backend/` becomes `api-node/`. `frontend/` becomes `web/`. Use `git mv`.

## 4. Database schema (migration `001_init.sql`)

```sql
CREATE EXTENSION IF NOT EXISTS vector;
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

CREATE TABLE documents (
  id            UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  original_name TEXT NOT NULL,
  stored_path   TEXT NOT NULL,
  mime_type     TEXT NOT NULL,
  size_bytes    BIGINT NOT NULL,
  page_count    INT DEFAULT 0,
  doc_type      TEXT,                      -- invoice|receipt|id_card|contract|other
  status        TEXT NOT NULL DEFAULT 'uploaded',
                -- uploaded|processing|ocr_done|extracted|ready|failed
  error         TEXT,
  created_at    TIMESTAMPTZ DEFAULT now(),
  updated_at    TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE pages (
  id             UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  document_id    UUID NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  page_number    INT NOT NULL,             -- 1-based
  image_path     TEXT NOT NULL,
  ocr_text       TEXT,
  ocr_confidence REAL,                     -- 0..100, mean word confidence
  word_count     INT,
  created_at     TIMESTAMPTZ DEFAULT now(),
  UNIQUE (document_id, page_number)
);

CREATE TABLE extracted_fields (
  id           UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  document_id  UUID NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  field_key    TEXT NOT NULL,
  field_value  TEXT,
  edited_value TEXT,                       -- user correction; NULL = untouched
  confidence   REAL,
  source_page  INT,
  is_verified  BOOLEAN NOT NULL DEFAULT false,
  created_at   TIMESTAMPTZ DEFAULT now(),
  updated_at   TIMESTAMPTZ DEFAULT now(),
  UNIQUE (document_id, field_key)
);

CREATE TABLE chunks (
  id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  document_id UUID NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  page_number INT,
  chunk_index INT NOT NULL,
  content     TEXT NOT NULL,
  embedding   VECTOR(768) NOT NULL,        -- nomic-embed-text dim
  created_at  TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE jobs (
  id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  document_id UUID NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  type        TEXT NOT NULL,               -- ocr|extract|embed
  status      TEXT NOT NULL DEFAULT 'queued', -- queued|running|succeeded|failed
  attempts    INT NOT NULL DEFAULT 0,
  error       TEXT,
  started_at  TIMESTAMPTZ,
  finished_at TIMESTAMPTZ,
  created_at  TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX chunks_embedding_hnsw_idx
  ON chunks USING hnsw (embedding vector_cosine_ops);
CREATE INDEX pages_document_id_idx        ON pages (document_id);
CREATE INDEX chunks_document_id_idx       ON chunks (document_id);
CREATE INDEX fields_document_id_idx       ON extracted_fields (document_id);
CREATE INDEX jobs_status_idx              ON jobs (status, created_at);
CREATE INDEX pages_ocr_text_trgm_idx      ON pages USING gin (ocr_text gin_trgm_ops);
-- requires: CREATE EXTENSION IF NOT EXISTS pg_trgm;
```

Use **HNSW, never IVFFlat** — IVFFlat trains centroids at build time and gives
degenerate recall on a near-empty table. (This bug was already hit and fixed in
the previous version of this app; do not reintroduce it.)

## 5. Express API (port 5051)

| Method | Path | Body / Query | Returns |
|---|---|---|---|
| GET | `/api/health` | – | `{ok, db, ocrService, ollama}` |
| POST | `/api/documents` | multipart, field `file` | `201 {id, status:'uploaded', jobId}` |
| GET | `/api/documents` | `?status=&docType=&limit=&offset=` | `{documents:[...], total}` |
| GET | `/api/documents/:id` | – | `{document, pages:[...], fields:[...], jobs:[...]}` |
| DELETE | `/api/documents/:id` | – | `{ok:true}` + removes files from `storage/` |
| GET | `/api/documents/:id/text` | – | `{text, pageCount}` |
| GET | `/api/documents/:id/pages/:n/image` | – | `image/png` bytes |
| POST | `/api/documents/:id/reprocess` | – | `{jobId}` — requeues from OCR |
| GET | `/api/jobs` | `?documentId=` | `{jobs:[...]}` |
| GET | `/api/jobs/:id` | – | `{job}` |
| PATCH | `/api/documents/:id/fields/:key` | `{editedValue?, isVerified?}` | `{field}` |
| GET | `/api/search` | `?q=&mode=hybrid\|keyword\|semantic` | `{results:[{documentId, originalName, pageNumber, snippet, score, matchType}]}` |
| POST | `/api/documents/:id/ask` | `{question, history}` | SSE stream |
| POST | `/api/ask` | `{question, history}` | SSE stream (all documents) |

SSE event shape (keep identical to the old app so the UI pattern carries over):
```
data: {"type":"token","token":"..."}
data: {"type":"sources","sources":[{documentId,originalName,pageNumber,snippet,similarity}]}
data: {"type":"done"}
data: {"type":"error","error":"..."}
```

Errors everywhere else: `{ error: "<message>" }` with a real status code
(400 validation, 404 missing, 502 upstream service down, 500 otherwise).

Upload limits: 25 MB, accept `application/pdf`, `image/png`, `image/jpeg`,
`image/tiff`, `image/webp`. Reject anything else with 400.

## 6. FastAPI service (port 8000)

| Method | Path | Body | Returns |
|---|---|---|---|
| GET | `/health` | – | `{ok, tesseractVersion, ollamaReachable}` |
| POST | `/pdf/split` | `{pdfPath, outDir, dpi?}` | `{pages:[{pageNumber, imagePath}]}` |
| POST | `/ocr/page` | `{imagePath, lang?, preprocess?}` | `{text, confidence, wordCount}` |
| POST | `/chunk` | `{pages:[{pageNumber,text}], chunkSize?, overlap?}` | `{chunks:[{pageNumber,chunkIndex,content}]}` |
| POST | `/embed` | `{texts:[...]}` | `{embeddings:[[...]], dim}` |
| POST | `/extract/fields` | `{text, docType?}` | `{docType, fields:[{key,value,confidence,sourcePage}]}` |
| POST | `/ask` | `{question, contextChunks:[...], history?}` | SSE token stream |

**OCR engine**: `pytesseract`, selected via `OCR_ENGINE=tesseract` env var behind
a small interface in `ocr_engine.py`, so PaddleOCR or a vision model can be
added later without touching callers. Confidence = mean of word-level `conf`
values from `image_to_data` (ignore `-1` entries). Preprocessing before OCR:
grayscale, autocontrast, and upscale to at least 1500px on the long edge.

**Field extraction**: LangChain `ChatOllama` (`llama3.2`, temperature 0) with a
strict JSON output parser and one retry on parse failure. Classify `docType`
first, then extract the field set for that type:
- `invoice`: invoice_number, invoice_date, due_date, vendor_name, vendor_address, customer_name, subtotal, tax, total, currency
- `receipt`: merchant_name, transaction_date, total, tax, payment_method, currency
- `id_card`: full_name, document_number, date_of_birth, expiry_date, issuing_authority, nationality
- `contract`: title, parties, effective_date, term, governing_law, total_value
- `other`: title, date, summary, key_entities

A field the model cannot find must be returned with `value: null` and
`confidence: 0` — never a guess, never omitted.

**Never** let the LLM claim it cannot read files. It only ever sees text.

## 7. Job pipeline

`POST /api/documents` inserts the document and queues an `ocr` job. An
in-process worker in `api-node` polls `jobs` (2s interval,
`FOR UPDATE SKIP LOCKED`) and chains:

```
ocr      -> pdf/split (PDF only) -> ocr/page per page -> insert pages
            -> documents.status = 'ocr_done'  -> queue 'extract'
extract  -> extract/fields on concatenated text -> upsert extracted_fields
            -> documents.doc_type, status = 'extracted' -> queue 'embed'
embed    -> chunk -> embed -> insert chunks
            -> documents.status = 'ready'
```

Any job failing 3 times sets `jobs.status='failed'`, `documents.status='failed'`
and `documents.error`. Job rows always record `attempts`, `error`, timings.
The worker must be startable independently (`npm run worker`) *and* run inside
the API process by default (`WORKER_ENABLED=true`).

## 8. Environment variables (`.env.example` must list all of these)

```
# --- api-node ---
PORT=5051
DATABASE_URL=postgresql://ocruser:ocrpassword@localhost:5432/ocrdb
OCR_SERVICE_URL=http://localhost:8000
STORAGE_DIR=../storage
MAX_UPLOAD_MB=25
WORKER_ENABLED=true
WORKER_POLL_MS=2000
JOB_MAX_ATTEMPTS=3

# --- ocr-service ---
OCR_PORT=8000
OCR_ENGINE=tesseract
TESSERACT_LANG=eng
PDF_DPI=200
OLLAMA_BASE_URL=http://localhost:11434
OLLAMA_CHAT_MODEL=llama3.2
OLLAMA_EMBED_MODEL=nomic-embed-text
EMBED_DIM=768
CHUNK_SIZE=1000
CHUNK_OVERLAP=150
RETRIEVE_TOP_K=6
```

Postgres user/db are renamed from `raguser`/`ragdb` to `ocruser`/`ocrdb`, and
the container from `rag-postgres` to `ocr-postgres`, with volume `ocr_pg_data`.
This means a fresh volume — that is intended, the old RAG data is not migrated.

## 9. Host prerequisites (document in README, verify in `/health`)

```bash
brew install tesseract poppler       # OCR engine + pdftoppm for pdf2image
brew install ollama && ollama serve
ollama pull llama3.2
ollama pull nomic-embed-text
docker compose up -d
```

Machine is an M1 with 8 GB RAM. Do not introduce PaddleOCR, a vision model, or
`llama3.1:8b` as a default — `llama3.2` (3B) + Tesseract is the chosen budget.

## 10. Code conventions

- Node: ESM (`"type": "module"`), 2-space indent, `async/await`, no TypeScript.
- Routes stay thin. Business logic lives in `services/`. A file in `services/`
  never receives `req`/`res`.
- Only `ocrClient.js` knows `OCR_SERVICE_URL`. Only `web/src/api/client.js`
  knows API paths.
- Python: type hints on public functions, pydantic schemas for every
  request/response, `snake_case` internally but **`camelCase` on the JSON wire**
  (use pydantic aliases) so Node and React see one consistent style.
- SQL: parameterised queries only. Never string-interpolate user input.
- No secrets in git. `.env` stays ignored; `.env.example` stays current.
- Every new dependency gets added to `package.json`/`requirements.txt` in the
  same commit that uses it.

## 11. Definition of done for the whole project

`scripts/smoke.sh` passes from a clean database: uploads the fixture invoice,
waits for `status=ready`, asserts OCR text contains the known string, asserts
`invoice_number` was extracted, asserts search finds the document, asserts the
ask endpoint streams a non-empty answer. Plus `web` builds with no errors and
all four routes render against the live API.
