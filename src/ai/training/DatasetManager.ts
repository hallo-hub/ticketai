import { prisma } from "../../database/client";
import type { ApprovalStatus } from "@prisma/client";
import fs from "node:fs/promises";
import path from "node:path";
import { env } from "../../config/env";

/**
 * Verwaltet den kontrollierten Lernzyklus (Punkt 6 der Vorgabe):
 * TrainingSuggestion (von KI vorgeschlagen) -> Team-Review -> TrainingExample (freigegeben,
 * versioniert). Es gibt KEINEN Pfad, der Nachrichten oder Tickets automatisch/ungeprüft in
 * TrainingExample überführt.
 */
export class DatasetManager {
  async createSuggestion(params: {
    ticketId: string;
    question: string;
    suggestedAnswer: string;
    category: string;
    tags: string[];
  }) {
    return prisma.trainingSuggestion.create({ data: params });
  }

  async listPending(limit = 20) {
    return prisma.trainingSuggestion.findMany({
      where: { status: "PENDING" },
      orderBy: { createdAt: "asc" },
      take: limit,
    });
  }

  async getCurrentDatasetVersion(): Promise<number> {
    const latest = await prisma.trainingExample.findFirst({
      orderBy: { datasetVersion: "desc" },
      select: { datasetVersion: true },
    });
    return latest?.datasetVersion ?? 0;
  }

  async approve(suggestionId: string, reviewerId: string, editedAnswer?: string) {
    const suggestion = await prisma.trainingSuggestion.findUniqueOrThrow({ where: { id: suggestionId } });
    const currentVersion = await this.getCurrentDatasetVersion();
    const targetVersion = currentVersion === 0 ? 1 : currentVersion; // wird erst bei "starten" hochgezählt

    const status: ApprovalStatus = editedAnswer ? "EDITED" : "APPROVED";

    const example = await prisma.trainingExample.create({
      data: {
        category: suggestion.category,
        question: suggestion.question,
        idealAnswer: editedAnswer ?? suggestion.suggestedAnswer,
        tags: suggestion.tags,
        creatorId: reviewerId,
        datasetVersion: targetVersion,
        status,
      },
    });

    await prisma.trainingSuggestion.update({
      where: { id: suggestionId },
      data: { status: "APPROVED", reviewedById: reviewerId, reviewedAt: new Date() },
    });

    return example;
  }

  async reject(suggestionId: string, reviewerId: string, note?: string) {
    return prisma.trainingSuggestion.update({
      where: { id: suggestionId },
      data: { status: "REJECTED", reviewedById: reviewerId, reviewNote: note, reviewedAt: new Date() },
    });
  }

  /**
   * Exportiert den aktuell freigegebenen Trainingsdatensatz als JSONL für die Python-
   * Fine-Tuning-Pipeline (instruction/response-Format).
   */
  async exportDatasetForTraining(datasetVersion: number): Promise<string> {
    const examples = await prisma.trainingExample.findMany({
      where: { datasetVersion, status: { in: ["APPROVED", "EDITED"] } },
    });

    const lines = examples.map((e) =>
      JSON.stringify({
        instruction: e.question,
        output: e.idealAnswer,
        category: e.category,
        tags: e.tags,
      })
    );

    await fs.mkdir(env.TRAINING_DATA_EXPORT_DIR, { recursive: true });
    const filePath = path.join(env.TRAINING_DATA_EXPORT_DIR, `dataset_v${datasetVersion}.jsonl`);
    await fs.writeFile(filePath, lines.join("\n"), "utf-8");
    return filePath;
  }

  async listVersions() {
    const versions = await prisma.trainingExample.groupBy({
      by: ["datasetVersion"],
      _count: { id: true },
      orderBy: { datasetVersion: "desc" },
    });
    return versions;
  }
}
