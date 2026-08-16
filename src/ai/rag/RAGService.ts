import { prisma } from "../../database/client";
import type { ModelAdapter } from "../adapters/ModelAdapter";

export interface RetrievedKnowledge {
  id: string;
  title: string;
  category: string;
  content: string;
  similarity: number;
}

/**
 * Retrieval-Augmented Generation gegen die Wissensdatenbank.
 * Ablauf: User-Frage -> lokales Embedding -> pgvector Cosine-Search -> Top-K relevante
 * Dokumente -> als Kontext an die AI Engine.
 *
 * Getrennt vom Training: Änderungen an KnowledgeEntry wirken sofort, ohne Fine-Tuning.
 */
export class RAGService {
  constructor(private readonly model: ModelAdapter, private readonly topK = 5) {}

  async retrieve(query: string, category?: string): Promise<RetrievedKnowledge[]> {
    const { embedding } = await this.model.embed(query);
    const vectorLiteral = `[${embedding.join(",")}]`;

    // Raw SQL, da pgvector-Operatoren (<=>) nicht nativ von Prisma unterstützt werden.
    const categoryFilter = category ? `AND category = $2` : "";
    const params: any[] = category ? [vectorLiteral, category, this.topK] : [vectorLiteral, this.topK];

    const rows = await prisma.$queryRawUnsafe<
      { id: string; title: string; category: string; content: string; similarity: number }[]
    >(
      `
      SELECT id, title, category, content, 1 - (embedding <=> $1::vector) AS similarity
      FROM "KnowledgeEntry"
      WHERE embedding IS NOT NULL ${categoryFilter}
      ORDER BY embedding <=> $1::vector
      LIMIT $${category ? 3 : 2}
      `,
      ...params
    );

    return rows;
  }

  buildContextBlock(entries: RetrievedKnowledge[]): string {
    if (entries.length === 0) return "Keine relevanten Wissensdatenbank-Einträge gefunden.";
    return entries
      .map(
        (e, i) =>
          `[Quelle ${i + 1} | ${e.category} | "${e.title}" | Relevanz ${(e.similarity * 100).toFixed(0)}%]\n${e.content}`
      )
      .join("\n\n");
  }

  async upsertEmbedding(entryId: string, content: string): Promise<void> {
    const { embedding } = await this.model.embed(content);
    const vectorLiteral = `[${embedding.join(",")}]`;
    await prisma.$executeRawUnsafe(
      `UPDATE "KnowledgeEntry" SET embedding = $1::vector WHERE id = $2`,
      vectorLiteral,
      entryId
    );
  }
}
