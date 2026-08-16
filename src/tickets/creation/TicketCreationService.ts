import { ChannelType, type Guild, PermissionFlagsBits } from "discord.js";
import { prisma } from "../../database/client";
import type { TicketTypeConfig } from "../../config/ticketTypes";
import { buildTicketEmbed, buildTicketActionRow } from "../handlers/TicketInterface";
import { logAction } from "../../utils/audit";
import { checkAndConsumeRateLimit } from "../../utils/rateLimit";

export class TicketCreationService {
  async createTicket(params: {
    guild: Guild;
    creatorId: string;
    ticketType: TicketTypeConfig;
    formData: Record<string, string>;
  }) {
    const { guild, creatorId, ticketType, formData } = params;

    const allowed = await checkAndConsumeRateLimit(`ticket-create:${creatorId}`, 3, 10 * 60 * 1000);
    if (!allowed) {
      throw new Error(
        "Du hast in kurzer Zeit zu viele Tickets erstellt. Bitte warte etwas, bevor du ein neues Ticket eröffnest."
      );
    }

    const config = await prisma.guildConfig.findUnique({ where: { guildId: guild.id } });
    const categoryIds = (config?.categoryChannelIds as Record<string, string>) ?? {};
    const categoryId = categoryIds[ticketType.key];

    if (!categoryId) {
      throw new Error(
        `Für den Ticket-Typ "${ticketType.label}" ist noch keine Discord-Kategorie konfiguriert. ` +
          `Ein Admin muss dies über /ki-config kategorie setzen einrichten.`
      );
    }

    const channel = await guild.channels.create({
      name: `${ticketType.emoji}-${creatorId}`.slice(0, 90),
      type: ChannelType.GuildText,
      parent: categoryId,
      permissionOverwrites: [
        { id: guild.roles.everyone.id, deny: [PermissionFlagsBits.ViewChannel] },
        {
          id: creatorId,
          allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory],
        },
      ],
    });

    const ticket = await prisma.ticket.create({
      data: {
        type: ticketType.key as any,
        channelId: channel.id,
        guildId: guild.id,
        creatorId,
        aiMode: ticketType.defaultAiMode as any,
        formData,
      },
    });

    const embed = buildTicketEmbed(ticket, ticketType);
    const row = buildTicketActionRow(ticket.id);
    await channel.send({ content: `<@${creatorId}>`, embeds: [embed], components: [row] });

    if (Object.keys(formData).length > 0) {
      const formSummary = Object.entries(formData)
        .map(([k, v]) => `**${k}:** ${v}`)
        .join("\n");
      await channel.send({ content: `📄 **Angaben aus dem Formular:**\n${formSummary}` });
    }

    await logAction({
      guildId: guild.id,
      action: "ticket.created",
      actorId: creatorId,
      ticketId: ticket.id,
      metadata: { type: ticketType.key },
    });

    return { ticket, channel };
  }
}
