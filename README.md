# Local RAG Chat (Ollama + LangChain + Node/Express + React)

Fully local RAG chat app. No cloud API keys, no external LLM API — the only
"external" piece is a local Postgres container running the pgvector extension,
which stores the document chunks and their embeddings.

## Architecture
```
React (Vite, :5173) --> Express API (:5051) --> LangChain --> Ollama (:11434)
                                                        |
                                              Postgres + pgvector
                                              (docker container, HNSW index)
```

## 0. Start Postgres (pgvector)
```bash
docker compose up -d
```
This brings up `rag-postgres` (pgvector/pgvector:pg16) on `localhost:5432`,
persisted to the `rag_pg_data` Docker volume. The backend creates the
`chunks` table and its HNSW index automatically on first run.

## 1. Install Ollama + pull models
```bash
brew install ollama
ollama serve                     # leave running in its own terminal

# in another terminal:
ollama pull llama3.2             # chat model, ~2GB — good for your 8GB M1
ollama pull nomic-embed-text     # embedding model, ~270MB
```

> If llama3.2 (3B) feels too basic once things are working, try
> `ollama pull llama3.1:8b` and change OLLAMA_CHAT_MODEL in backend/.env —
> it'll run on 8GB but will be slower with other apps open.

## 2. Backend setup
```bash
cd backend
cp .env.example .env
npm install
npm run dev
```
Backend runs on http://localhost:5051. On first run there's no knowledge
base yet — upload a document first (step 4).

## 3. Frontend setup
```bash
cd frontend
npm install
npm run dev
```
Opens at http://localhost:5173 (Vite proxies /api to the backend).

## 4. Use it
1. In the UI, upload a `.txt`, `.md`, or `.pdf` file — it gets chunked,
   embedded via `nomic-embed-text`, and stored in Postgres/pgvector
   (persisted in the `rag_pg_data` Docker volume, survives restarts).
   Re-uploading a file with the same name replaces its old chunks.
2. Ask a question in the chat box. The backend retrieves the top 6 relevant
   chunks, stuffs them into the prompt, and streams the LLM's answer back
   token-by-token via Server-Sent Events. Recent chat turns are sent along
   as history, so follow-up questions work without repeating context.
3. Each assistant reply has a collapsible "sources" section showing which
   chunks were used.

## Notes on your M1 (8GB)
- Close heavy apps (Chrome with many tabs, etc.) before running the 8B model.
- llama3.2:3B is the sweet spot for smooth local dev on this machine.
- The vector store lives in the `rag-postgres` Docker container/volume, not
  on the app's filesystem.
- To wipe the knowledge base: `curl -X DELETE localhost:5051/api/chunks`
  (or `docker exec rag-postgres psql -U raguser -d ragdb -c "DELETE FROM chunks;"`).

## API endpoints (for reference)
- `GET    /api/status` — health check + whether a knowledge base exists
- `GET    /api/chunks` — list stored chunks (debugging)
- `DELETE /api/chunks` — wipe the knowledge base
- `GET    /api/debug/retrieve?q=...` — run retrieval directly, bypassing the LLM
- `POST   /api/ingest/text` — `{ text, sourceName }`
- `POST   /api/ingest/file` — multipart form, field name `file`
- `POST   /api/chat/stream` — `{ message, history }`, returns SSE stream of tokens
