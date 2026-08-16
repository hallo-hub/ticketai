import { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder } from "discord.js";
import type { Ticket } from "@prisma/client";
import type { TicketTypeConfig } from "../../config/ticketTypes";

const STATUS_LABEL: Record<string, string> = {
  OPEN: "🟢 Offen",
  CLAIMED: "🟡 Übernommen",
  CLOSED: "🔴 Geschlossen",
};

const AI_MODE_LABEL: Record<string, string> = {
  AI_ONLY: "🟢 Aktiv (KI antwortet automatisch)",
  ASSIST: "🟡 Assistenz (KI schlägt vor)",
  TEAM_ONLY: "🔴 Deaktiviert (nur Team)",
};

export function buildTicketEmbed(ticket: Ticket, ticketType: TicketTypeConfig): EmbedBuilder {
  return new EmbedBuilder()
    .setTitle("🎫 Ticket")
    .addFields(
      { name: "Kategorie", value: ticketType.label, inline: true },
      { name: "Ersteller", value: `<@${ticket.creatorId}>`, inline: true },
      { name: "Status", value: STATUS_LABEL[ticket.status], inline: true },
      { name: "KI", value: AI_MODE_LABEL[ticket.aiMode], inline: true },
      { name: "Zuständig", value: ticket.claimedById ? `<@${ticket.claimedById}>` : "Noch niemand", inline: true }
    )
    .setColor(ticket.status === "CLOSED" ? 0xed4245 : 0x57f287);
}

export function buildTicketActionRow(ticketId: string): ActionRowBuilder<ButtonBuilder> {
  return new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId(`ticket-ai-toggle:${ticketId}`).setLabel("KI").setEmoji("🤖").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId(`ticket-claim:${ticketId}`).setLabel("Übernehmen").setEmoji("👤").setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId(`ticket-summary:${ticketId}`).setLabel("Zusammenfassung").setEmoji("📋").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId(`ticket-close:${ticketId}`).setLabel("Schließen").setEmoji("🔒").setStyle(ButtonStyle.Danger),
    new ButtonBuilder().setCustomId(`ticket-settings:${ticketId}`).setLabel("Einstellungen").setEmoji("⚙️").setStyle(ButtonStyle.Secondary)
  );
}
