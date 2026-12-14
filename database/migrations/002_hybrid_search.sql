-- Hybrid search: adds keyword (full-text) search next to the existing vector search.
--
-- "tsv" is a GENERATED column: Postgres fills it automatically from "content"
-- whenever a chunk is inserted, so you do NOT change any upload code.
--
-- Why regexp_replace? Postgres reads "E-3307" as the letter "e" plus the NEGATIVE
-- NUMBER "-3307", so searching for 3307 would never match. Replacing a hyphen that sits
-- between two characters with a space turns "E-3307" into "E 3307" and fixes it.
-- It also makes part numbers like RT-PSU-12V-25 searchable by each piece.
--
-- Safe to run on a database that already has chunks, and safe to run twice.

DROP INDEX IF EXISTS chunks_tsv_idx;
ALTER TABLE chunks DROP COLUMN IF EXISTS tsv;

ALTER TABLE chunks
  ADD COLUMN tsv tsvector
  GENERATED ALWAYS AS (
    to_tsvector('english', regexp_replace(content, '(?<=\w)-(?=\w)', ' ', 'g'))
  ) STORED;

-- GIN index = fast "which chunks contain this word" lookups
CREATE INDEX chunks_tsv_idx ON chunks USING gin (tsv);
