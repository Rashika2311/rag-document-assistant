-- Enables the vector column type and similarity operators
CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE users (
  id            SERIAL PRIMARY KEY,
  email         TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  created_at    TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE documents (
  id         SERIAL PRIMARY KEY,
  user_id    INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  filename   TEXT NOT NULL,
  file_hash  TEXT NOT NULL,                       -- SHA-256, used to skip re-embedding the same file
  status     TEXT NOT NULL DEFAULT 'processing',  -- processing | ready | failed
  error      TEXT,
  page_count INT,
  created_at TIMESTAMPTZ DEFAULT now(),
  UNIQUE (user_id, file_hash)
);

-- One row per piece of text. vector(384) must match the embedding model
-- (all-MiniLM-L6-v2 outputs 384 numbers). Change both together or searches will fail.
CREATE TABLE chunks (
  id          SERIAL PRIMARY KEY,
  document_id INT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  page_number INT NOT NULL,
  chunk_index INT NOT NULL,
  content     TEXT NOT NULL,
  embedding   vector(384),
  -- auto-filled keyword index column used by hybrid search
  tsv         tsvector GENERATED ALWAYS AS (to_tsvector('english', regexp_replace(content, '(?<=\w)-(?=\w)', ' ', 'g'))) STORED
);
CREATE INDEX chunks_document_idx  ON chunks (document_id);
CREATE INDEX chunks_embedding_idx ON chunks USING hnsw (embedding vector_cosine_ops);
CREATE INDEX chunks_tsv_idx ON chunks USING gin (tsv);

CREATE TABLE conversations (
  id          SERIAL PRIMARY KEY,
  user_id     INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  document_id INT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  created_at  TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE messages (
  id              SERIAL PRIMARY KEY,
  conversation_id INT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  role            TEXT NOT NULL,          -- user | assistant
  content         TEXT NOT NULL,
  sources         JSONB,                  -- [{page, snippet, similarity}]
  input_tokens    INT DEFAULT 0,
  output_tokens   INT DEFAULT 0,
  cost_usd        NUMERIC(10,6) DEFAULT 0, -- hypothetical cost (you pay $0 on free tiers)
  feedback        SMALLINT,               -- 1 = good, -1 = bad
  created_at      TIMESTAMPTZ DEFAULT now()
);
CREATE INDEX messages_conversation_idx ON messages (conversation_id, id);

CREATE TABLE daily_usage (
  user_id   INT REFERENCES users(id) ON DELETE CASCADE,
  day       DATE NOT NULL,
  questions INT DEFAULT 0,
  uploads   INT DEFAULT 0,
  cost_usd  NUMERIC(10,6) DEFAULT 0,
  PRIMARY KEY (user_id, day)
);
