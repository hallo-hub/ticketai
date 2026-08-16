import { prisma } from "../database/client";
import { logger } from "./logger";

export interface LogActionParams {
  guildId: string;
  action: string;
  actorId?: string;
  ticketId?: string;
  metadata?: Record<string, unknown>;
}

/**
 * Zentrale Logging-Funktion für alle in Punkt 22 geforderten Ereignisse:
 * Ticket-Erstellung/-Schließung/-Übernahme, KI-Antwort/-Eskalation/-Aktivierung/-Deaktivierung,
 * Wissenseintrag, Trainingsdatensatz, Trainingslauf, Modellversion, Rollback.
 */
export async function logAction(params: LogActionParams): Promise<void> {
  try {
    await prisma.auditLog.create({
      data: {
        guildId: params.guildId,
        action: params.action,
        actorId: params.actorId,
        ticketId: params.ticketId,
        metadata: params.metadata as any,
      },
    });
  } catch (err) {
    // Logging darf niemals den eigentlichen Ablauf blockieren
    logger.error({ err, params }, "Audit-Log konnte nicht geschrieben werden");
  }
}
