CREATE EXTENSION IF NOT EXISTS vector;
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS pg_trgm;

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
