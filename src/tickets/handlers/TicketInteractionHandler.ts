import {
  ButtonInteraction,
  ChannelType,
  ModalSubmitInteraction,
  StringSelectMenuInteraction,
  TextChannel,
} from "discord.js";
import { prisma } from "../../database/client";
import { getTicketTypeConfig } from "../../config/ticketTypes";
import { buildTicketModal, hasMoreFormPages } from "../forms/FormBuilder";
import { TicketCreationService } from "../creation/TicketCreationService";
import { buildTicketEmbed, buildTicketActionRow } from "./TicketInterface";
import { memberHasPermission, PERMISSIONS } from "../../config/permissions";
import { getAIEngine } from "../../ai/engine/createAIEngine";
import { logAction } from "../../utils/audit";
import { DatasetManager } from "../../ai/training/DatasetManager";

const creationService = new TicketCreationService();
const datasetManager = new DatasetManager();

// temporärer In-Memory-Store für mehrseitige Formulardaten (Modal-Ketten)
const pendingFormData = new Map<string, Record<string, string>>();

export async function handleTicketTypeSelect(interaction: StringSelectMenuInteraction) {
  const key = interaction.values[0];
  const ticketType = getTicketTypeConfig(key);
  if (!ticketType) return interaction.reply({ content: "Unbekannter Ticket-Typ.", ephemeral: true });

  if (ticketType.fields.length === 0) {
    await createTicketDirectly(interaction, ticketType.key, {});
    return;
  }

  await interaction.showModal(buildTicketModal(ticketType, 0));
}

export async function handleTicketFormSubmit(interaction: ModalSubmitInteraction) {
  const [, typeKey, pageStr] = interaction.customId.split(":");
  const page = Number(pageStr);
  const ticketType = getTicketTypeConfig(typeKey);
  if (!ticketType) return interaction.reply({ content: "Unbekannter Ticket-Typ.", ephemeral: true });

  const dataKey = `${interaction.user.id}:${typeKey}`;
  const existing = pendingFormData.get(dataKey) ?? {};

  for (const field of ticketType.fields.slice(page * 5, page * 5 + 5)) {
    existing[field.label] = interaction.fields.getTextInputValue(field.id) || "-";
  }
  pendingFormData.set(dataKey, existing);

  if (hasMoreFormPages(ticketType, page)) {
    await interaction.reply({
      content: "Bitte fülle das nächste Formular aus.",
      ephemeral: true,
    });
    // In einer vollständigen UI würde hier ein Button gezeigt, der das nächste showModal auslöst
    // (Discord erlaubt showModal nur als direkte Antwort auf eine Interaktion).
    return;
  }

  pendingFormData.delete(dataKey);
  await createTicketDirectly(interaction, typeKey, existing);
}

async function createTicketDirectly(
  interaction: StringSelectMenuInteraction | ModalSubmitInteraction,
  typeKey: string,
  formData: Record<string, string>
) {
  const ticketType = getTicketTypeConfig(typeKey)!;
  if (!interaction.guild) return;

  try {
    const { channel } = await creationService.createTicket({
      guild: interaction.guild,
      creatorId: interaction.user.id,
      ticketType,
      formData,
    });
    await interaction.reply({ content: `Dein Ticket wurde erstellt: <#${channel.id}>`, ephemeral: true });
  } catch (err) {
    await interaction.reply({ content: `Fehler: ${(err as Error).message}`, ephemeral: true });
  }
}

export async function handleTicketButton(interaction: ButtonInteraction) {
  const [action, ticketId] = interaction.customId.split(":");
  const ticket = await prisma.ticket.findUnique({ where: { id: ticketId } });
  if (!ticket) return interaction.reply({ content: "Ticket nicht gefunden.", ephemeral: true });

  const member = interaction.member;
  if (!member || !("roles" in member)) return;

  switch (action) {
    case "ticket-claim": {
      if (!(await memberHasPermission(member as any, ticket.guildId, PERMISSIONS.TICKET_CLAIM))) {
        return interaction.reply({ content: "Du darfst Tickets nicht übernehmen.", ephemeral: true });
      }
      const updated = await prisma.ticket.update({
        where: { id: ticketId },
        data: { status: "CLAIMED", claimedById: interaction.user.id },
      });
      await logAction({ guildId: ticket.guildId, action: "ticket.claimed", actorId: interaction.user.id, ticketId });
      await refreshTicketEmbed(interaction, updated);
      break;
    }
    case "ticket-close": {
      if (!(await memberHasPermission(member as any, ticket.guildId, PERMISSIONS.TICKET_CLOSE))) {
        return interaction.reply({ content: "Du darfst dieses Ticket nicht schließen.", ephemeral: true });
      }
      await closeTicket(interaction, ticket);
      break;
    }
    case "ticket-ai-toggle": {
      if (!(await memberHasPermission(member as any, ticket.guildId, PERMISSIONS.AI_MODE_CHANGE))) {
        return interaction.reply({ content: "Du darfst den KI-Modus nicht ändern.", ephemeral: true });
      }
      const nextMode = ticket.aiMode === "AI_ONLY" ? "ASSIST" : ticket.aiMode === "ASSIST" ? "TEAM_ONLY" : "AI_ONLY";
      const updated = await prisma.ticket.update({ where: { id: ticketId }, data: { aiMode: nextMode } });
      await logAction({
        guildId: ticket.guildId,
        action: nextMode === "TEAM_ONLY" ? "ai.deactivated" : "ai.activated",
        actorId: interaction.user.id,
        ticketId,
        metadata: { mode: nextMode },
      });
      await refreshTicketEmbed(interaction, updated);
      break;
    }
    case "ticket-summary": {
      await interaction.deferReply({ ephemeral: true });
      const ticketType = getTicketTypeConfig(ticket.type)!;
      const messages = await prisma.ticketMessage.findMany({
        where: { ticketId }, orderBy: { createdAt: "asc" },
      });
      const transcript = messages.map((m) => `${m.authorType}: ${m.content}`).join("\n");
      const summary = await getAIEngine().summarizeTicketForClosing(ticketId, ticketType, transcript);
      await interaction.editReply({ content: summary });
      break;
    }
    case "ticket-settings": {
      await interaction.reply({
        content: "Einstellungen werden über `/ki-config` und `/ticket einstellungen` verwaltet.",
        ephemeral: true,
      });
      break;
    }
  }
}

/** Behandelt Senden/Bearbeiten/Ablehnen eines KI-Antwortvorschlags im Assistenz-Modus. */
export async function handleAISuggestionButton(interaction: ButtonInteraction) {
  const [action, ticketId] = interaction.customId.split(":");
  const ticket = await prisma.ticket.findUnique({ where: { id: ticketId } });
  if (!ticket) return interaction.reply({ content: "Ticket nicht gefunden.", ephemeral: true });

  const suggestionText = interaction.message.content
    .replace("🤖 **KI-Antwortvorschlag:**\n", "")
    .replace(/\n\n⚠️ KI empfiehlt Eskalation\.$/, "");

  switch (action) {
    case "ai-suggest-send": {
      await interaction.update({ content: `✅ **Gesendet von <@${interaction.user.id}>:**\n${suggestionText}`, components: [] });
      await prisma.ticketMessage.create({
        data: { ticketId, authorId: interaction.user.id, authorType: "staff", content: suggestionText },
      });
      await logAction({ guildId: ticket.guildId, action: "ai.response", actorId: interaction.user.id, ticketId, metadata: { mode: "assist-approved" } });
      break;
    }
    case "ai-suggest-reject": {
      await interaction.update({ content: `❌ **Vorschlag abgelehnt von <@${interaction.user.id}>**`, components: [] });
      break;
    }
    case "ai-suggest-edit": {
      await interaction.reply({
        content: "Bitte antworte direkt im Ticket mit deiner eigenen, bearbeiteten Antwort - der Vorschlag wurde verworfen.",
        ephemeral: true,
      });
      await interaction.message.edit({ content: `✏️ **Vorschlag wird bearbeitet von <@${interaction.user.id}>**`, components: [] });
      break;
    }
  }
}

async function refreshTicketEmbed(interaction: ButtonInteraction, ticket: NonNullable<Awaited<ReturnType<typeof prisma.ticket.findUnique>>>) {
  const ticketType = getTicketTypeConfig(ticket.type)!;
  await interaction.update({
    embeds: [buildTicketEmbed(ticket, ticketType)],
    components: [buildTicketActionRow(ticket.id)],
  });
}

async function closeTicket(interaction: ButtonInteraction, ticket: { id: string; guildId: string; type: string; channelId: string }) {
  await interaction.deferReply();

  const ticketType = getTicketTypeConfig(ticket.type)!;
  const messages = await prisma.ticketMessage.findMany({ where: { ticketId: ticket.id }, orderBy: { createdAt: "asc" } });
  const transcript = messages.map((m) => `${m.authorType}: ${m.content}`).join("\n");

  await prisma.ticket.update({
    where: { id: ticket.id },
    data: { status: "CLOSED", closedAt: new Date(), closeReason: "Manuell geschlossen" },
  });

  await logAction({ guildId: ticket.guildId, action: "ticket.closed", actorId: interaction.user.id, ticketId: ticket.id });

  // KI erstellt (nur) einen Lernvorschlag - kein automatisches Training!
  if (messages.length >= 2) {
    const proposal = await getAIEngine().proposeLearningExample({ ticketType, transcript });
    if (proposal?.question && proposal?.idealAnswer) {
      await datasetManager.createSuggestion({
        ticketId: ticket.id,
        question: proposal.question,
        suggestedAnswer: proposal.idealAnswer,
        category: proposal.category ?? ticketType.key,
        tags: proposal.tags ?? [],
      });
    }
  }

  await interaction.editReply("🔒 Ticket wurde geschlossen. Der Kanal wird archiviert.");

  const channel = interaction.channel as TextChannel;
  if (channel && channel.type === ChannelType.GuildText) {
    await channel.permissionOverwrites.edit(ticket.channelId, {}).catch(() => {});
    // Archivierung/Löschung gemäß konfigurierbarer Aufbewahrungsdauer erfolgt über
    // einen geplanten Cleanup-Job, siehe src/utils/retention.ts
  }
}
