import { ActionRowBuilder, ButtonBuilder, ButtonStyle, Message } from "discord.js";
import { prisma } from "../../database/client";
import { getTicketTypeConfig } from "../../config/ticketTypes";
import { getAIEngine } from "../../ai/engine/createAIEngine";
import { logAction } from "../../utils/audit";
import { checkAndConsumeRateLimit } from "../../utils/rateLimit";

/**
 * Wird für jede Nachricht in einem Ticket-Kanal aufgerufen.
 * - AI_ONLY: KI antwortet automatisch
 * - ASSIST: KI postet einen Vorschlag mit Buttons (Senden/Bearbeiten/Ablehnen) für das Team
 * - TEAM_ONLY: KI bleibt still
 */
export async function handleTicketMessage(message: Message) {
  if (message.author.bot) return;

  const ticket = await prisma.ticket.findUnique({ where: { channelId: message.channelId } });
  if (!ticket || ticket.status === "CLOSED") return;
  if (message.author.id !== ticket.creatorId) return; // nur Nutzeranfragen lösen KI aus, keine Teamnachrichten
  if (ticket.aiMode === "TEAM_ONLY") return;

  const allowed = await checkAndConsumeRateLimit(`ai-request:${ticket.id}`, 10, 60 * 1000);
  if (!allowed) {
    await message.reply("Bitte warte einen Moment, bevor du die nächste Anfrage stellst.");
    return;
  }

  const ticketType = getTicketTypeConfig(ticket.type)!;
  const engine = getAIEngine();

  const typing = message.channel.isTextBased() && "sendTyping" in message.channel ? message.channel.sendTyping() : Promise.resolve();
  await typing;

  const response = await engine.answer({ ticketId: ticket.id, ticketType, userMessage: message.content });

  if (response.escalated) {
    await logAction({
      guildId: ticket.guildId,
      action: "ai.escalated",
      ticketId: ticket.id,
      metadata: { reason: "unsicher", knowledgeUsed: response.usedKnowledge },
    });
  }

  if (ticket.aiMode === "AI_ONLY") {
    await message.reply(response.content);
    await logAction({ guildId: ticket.guildId, action: "ai.response", ticketId: ticket.id, metadata: { latencyMs: response.latencyMs } });
    return;
  }

  // ASSIST-Modus: Vorschlag posten, Team entscheidet
  const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId(`ai-suggest-send:${ticket.id}`).setLabel("Senden").setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId(`ai-suggest-edit:${ticket.id}`).setLabel("Bearbeiten").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId(`ai-suggest-reject:${ticket.id}`).setLabel("Ablehnen").setStyle(ButtonStyle.Danger)
  );

  await message.channel.send({
    content: `🤖 **KI-Antwortvorschlag:**\n${response.content}${response.escalated ? "\n\n⚠️ KI empfiehlt Eskalation." : ""}`,
    components: [row],
  });
}
