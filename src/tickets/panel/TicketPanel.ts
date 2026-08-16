import {
  ActionRowBuilder,
  EmbedBuilder,
  StringSelectMenuBuilder,
  StringSelectMenuOptionBuilder,
  TextChannel,
} from "discord.js";
import { TICKET_TYPES } from "../../config/ticketTypes";
import { prisma } from "../../database/client";

export const TICKET_SELECT_MENU_ID = "ticket-panel-select";

export function buildPanelEmbed(): EmbedBuilder {
  return new EmbedBuilder()
    .setTitle("🎫 Support-Center")
    .setDescription("Wähle aus, worum es in deinem Anliegen geht.")
    .setColor(0x5865f2);
}

export function buildPanelSelectRow(): ActionRowBuilder<StringSelectMenuBuilder> {
  const menu = new StringSelectMenuBuilder()
    .setCustomId(TICKET_SELECT_MENU_ID)
    .setPlaceholder("Ticket-Typ auswählen...")
    .addOptions(
      TICKET_TYPES.map((t) =>
        new StringSelectMenuOptionBuilder().setLabel(t.label).setEmoji(t.emoji).setValue(t.key).setDescription(
          t.description.slice(0, 100)
        )
      )
    );
  return new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(menu);
}

/** Postet das Panel einmalig in einen Channel und merkt sich Channel/Message-ID in GuildConfig. */
export async function publishPanel(channel: TextChannel) {
  const message = await channel.send({
    embeds: [buildPanelEmbed()],
    components: [buildPanelSelectRow()],
  });

  await prisma.guildConfig.upsert({
    where: { guildId: channel.guildId },
    update: { panelChannelId: channel.id, panelMessageId: message.id },
    create: {
      guildId: channel.guildId,
      categoryChannelIds: {},
      permissionRoles: {},
      panelChannelId: channel.id,
      panelMessageId: message.id,
    },
  });

  return message;
}
