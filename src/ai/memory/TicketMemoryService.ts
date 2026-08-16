import { prisma } from "../../database/client";
import type { ModelAdapter } from "../adapters/ModelAdapter";
import type { ChatMessage } from "../adapters/ModelAdapter";

const SUMMARIZE_AFTER_MESSAGES = 12; // ab dieser Nachrichtenzahl wird zusammengefasst statt Vollverlauf zu senden
const RECENT_MESSAGES_KEPT = 6; // wie viele der letzten Nachrichten trotzdem im Klartext mitgehen

/**
 * Verwaltet das Gedächtnis eines einzelnen Tickets:
 * - hält die letzten N Nachrichten im Klartext
 * - fasst ältere Nachrichten automatisch zusammen, damit nicht bei jeder Anfrage
 *   der komplette Verlauf ans Modell muss (Punkt 13 der Vorgabe)
 */
export class TicketMemoryService {
  constructor(private readonly model: ModelAdapter) {}

  async getOrCreate(ticketId: string) {
    return prisma.ticketMemory.upsert({
      where: { ticketId },
      update: {},
      create: { ticketId },
    });
  }

  async buildContextForPrompt(ticketId: string): Promise<ChatMessage[]> {
    const memory = await this.getOrCreate(ticketId);
    const recentMessages = await prisma.ticketMessage.findMany({
      where: { ticketId },
      orderBy: { createdAt: "desc" },
      take: RECENT_MESSAGES_KEPT,
    });
    recentMessages.reverse();

    const context: ChatMessage[] = [];
    if (memory.summary) {
      context.push({
        role: "system",
        content: `Bisherige Ticket-Zusammenfassung (älterer Verlauf, bereits komprimiert):\n${memory.summary}`,
      });
    }
    for (const m of recentMessages) {
      context.push({
        role: m.authorType === "user" ? "user" : "assistant",
        content: m.content,
      });
    }
    return context;
  }

  /** Wird nach jeder N-ten Nachricht aufgerufen, um alte Nachrichten zu komprimieren. */
  async maybeSummarize(ticketId: string): Promise<void> {
    const totalCount = await prisma.ticketMessage.count({ where: { ticketId } });
    if (totalCount < SUMMARIZE_AFTER_MESSAGES) return;

    const toSummarize = await prisma.ticketMessage.findMany({
      where: { ticketId },
      orderBy: { createdAt: "asc" },
      take: totalCount - RECENT_MESSAGES_KEPT,
    });
    if (toSummarize.length === 0) return;

    const memory = await this.getOrCreate(ticketId);
    const transcript = toSummarize.map((m) => `${m.authorType}: ${m.content}`).join("\n");

    const result = await this.model.chat([
      {
        role: "system",
        content:
          "Du fasst einen Support-Ticket-Verlauf präzise auf Deutsch zusammen. " +
          "Nenne: Anliegen, wichtige Fakten, bereits gegebene Antworten, offene Fragen, " +
          "relevante Entscheidungen. Erfinde nichts, was nicht im Verlauf steht.",
      },
      {
        role: "user",
        content: `Bisherige Zusammenfassung:\n${memory.summary ?? "(keine)"}\n\nNeuer Verlaufsteil:\n${transcript}\n\nAktualisiere die Zusammenfassung.`,
      },
    ]);

    await prisma.ticketMemory.update({
      where: { ticketId },
      data: { summary: result.content, lastSummarizedAt: new Date() },
    });
  }

  async recordMessage(ticketId: string, authorId: string, authorType: "user" | "ai" | "staff", content: string) {
    await prisma.ticketMessage.create({
      data: { ticketId, authorId, authorType, content },
    });
    await this.maybeSummarize(ticketId);
  }
}
