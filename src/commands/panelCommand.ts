import { ChatInputCommandInteraction, PermissionFlagsBits, SlashCommandBuilder, TextChannel } from "discord.js";
import { publishPanel } from "../tickets/panel/TicketPanel";

export const data = new SlashCommandBuilder()
  .setName("panel")
  .setDescription("Postet das zentrale Support-Ticket-Panel in diesem Kanal")
  .setDefaultMemberPermissions(PermissionFlagsBits.Administrator);

export async function execute(interaction: ChatInputCommandInteraction) {
  const channel = interaction.channel;
  if (!channel || !(channel instanceof TextChannel)) {
    await interaction.reply({ content: "Dieser Befehl funktioniert nur in Textkanälen.", ephemeral: true });
    return;
  }
  await publishPanel(channel);
  await interaction.reply({ content: "✅ Panel wurde gepostet.", ephemeral: true });
}
