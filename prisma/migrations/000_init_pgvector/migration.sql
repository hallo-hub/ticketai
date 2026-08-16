-- pgvector-Erweiterung aktivieren
CREATE EXTENSION IF NOT EXISTS vector;

-- Embedding-Spalte für semantische Suche (1024 Dimensionen = multilingual-e5-large / nomic-embed-text)
ALTER TABLE "KnowledgeEntry" ADD COLUMN IF NOT EXISTS embedding vector(1024);

-- IVFFlat-Index für schnelle Vektorsuche (Cosine-Distanz)
CREATE INDEX IF NOT EXISTS knowledge_entry_embedding_idx
  ON "KnowledgeEntry"
  USING ivfflat (embedding vector_cosine_ops)
  WITH (lists = 100);
