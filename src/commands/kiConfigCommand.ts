import { ChatInputCommandInteraction, PermissionFlagsBits, SlashCommandBuilder } from "discord.js";
import { prisma } from "../database/client";
import { TICKET_TYPES } from "../config/ticketTypes";
import { PERMISSIONS } from "../config/permissions";

export const data = new SlashCommandBuilder()
  .setName("ki-config")
  .setDescription("Grundkonfiguration des Ticket-Systems (nur Administratoren)")
  .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
  .addSubcommand((sc) =>
    sc
      .setName("kategorie")
      .setDescription("Discord-Kategorie für einen Ticket-Typ setzen")
      .addStringOption((o) =>
        o
          .setName("typ")
          .setDescription("Ticket-Typ")
          .setRequired(true)
          .addChoices(...TICKET_TYPES.map((t) => ({ name: t.label, value: t.key })))
      )
      .addChannelOption((o) => o.setName("kategorie_channel").setDescription("Discord-Kategorie").setRequired(true))
  )
  .addSubcommand((sc) =>
    sc
      .setName("berechtigung")
      .setDescription("Rolle für eine Berechtigung setzen")
      .addStringOption((o) =>
        o
          .setName("berechtigung")
          .setDescription("Berechtigung")
          .setRequired(true)
          .addChoices(...Object.values(PERMISSIONS).map((p) => ({ name: p, value: p })))
      )
      .addRoleOption((o) => o.setName("rolle").setDescription("Rolle").setRequired(true))
  )
  .addSubcommand((sc) =>
    sc
      .setName("aufbewahrung")
      .setDescription("Aufbewahrungsdauer für geschlossene Tickets (Tage)")
      .addIntegerOption((o) => o.setName("tage").setDescription("Tage").setRequired(true))
  );

export async function execute(interaction: ChatInputCommandInteraction) {
  const guildId = interaction.guildId!;
  const sub = interaction.options.getSubcommand();

  const existing = await prisma.guildConfig.findUnique({ where: { guildId } });
  const categoryChannelIds = (existing?.categoryChannelIds as Record<string, string>) ?? {};
  const permissionRoles = (existing?.permissionRoles as Record<string, string[]>) ?? {};

  if (sub === "kategorie") {
    const typ = interaction.options.getString("typ", true);
    const channel = interaction.options.getChannel("kategorie_channel", true);
    categoryChannelIds[typ] = channel.id;

    await prisma.guildConfig.upsert({
      where: { guildId },
      update: { categoryChannelIds },
      create: { guildId, categoryChannelIds, permissionRoles: {} },
    });
    await interaction.reply({ content: `✅ Kategorie für **${typ}** gesetzt auf <#${channel.id}>`, ephemeral: true });
  }

  if (sub === "berechtigung") {
    const permission = interaction.options.getString("berechtigung", true);
    const role = interaction.options.getRole("rolle", true);
    permissionRoles[permission] = [...(permissionRoles[permission] ?? []), role.id].filter(
      (v, i, arr) => arr.indexOf(v) === i
    );

    await prisma.guildConfig.upsert({
      where: { guildId },
      update: { permissionRoles },
      create: { guildId, categoryChannelIds: {}, permissionRoles },
    });
    await interaction.reply({ content: `✅ Rolle <@&${role.id}> erhält Berechtigung \`${permission}\``, ephemeral: true });
  }

  if (sub === "aufbewahrung") {
    const tage = interaction.options.getInteger("tage", true);
    await prisma.guildConfig.upsert({
      where: { guildId },
      update: { retentionDays: tage },
      create: { guildId, categoryChannelIds: {}, permissionRoles: {}, retentionDays: tage },
    });
    await interaction.reply({ content: `✅ Aufbewahrungsdauer auf ${tage} Tage gesetzt.`, ephemeral: true });
  }
}
