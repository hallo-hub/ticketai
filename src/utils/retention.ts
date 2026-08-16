import { prisma } from "../database/client";
import { logger } from "./logger";

/**
 * Löscht geschlossene Tickets (inkl. Nachrichten/Memory über Cascade) älter als die pro Guild
 * konfigurierte Aufbewahrungsdauer. Sollte per Cron/Scheduled Task regelmäßig aufgerufen werden
 * (siehe src/index.ts - setInterval Registrierung).
 */
export async function cleanupExpiredTickets(): Promise<void> {
  const configs = await prisma.guildConfig.findMany();

  for (const config of configs) {
    const cutoff = new Date(Date.now() - config.retentionDays * 24 * 60 * 60 * 1000);

    const result = await prisma.ticket.deleteMany({
      where: { guildId: config.guildId, status: "CLOSED", closedAt: { lt: cutoff } },
    });

    if (result.count > 0) {
      logger.info({ guildId: config.guildId, deleted: result.count }, "Alte Tickets gemäß Aufbewahrungsfrist gelöscht");
    }
  }
}

/**
 * Löscht abgelehnte/nicht mehr benötigte Trainingsvorschläge älter als die konfigurierte Frist.
 * Freigegebene TrainingExamples werden NICHT automatisch gelöscht, da sie die Historie der
 * produktiven Modellversionen begründen - Löschung dort nur explizit über Admin-Befehl.
 */
export async function cleanupExpiredTrainingSuggestions(retentionDays: number): Promise<void> {
  const cutoff = new Date(Date.now() - retentionDays * 24 * 60 * 60 * 1000);
  const result = await prisma.trainingSuggestion.deleteMany({
    where: { status: { in: ["REJECTED", "PENDING"] }, createdAt: { lt: cutoff } },
  });
  if (result.count > 0) {
    logger.info({ deleted: result.count }, "Alte Trainingsvorschläge gelöscht");
  }
}
