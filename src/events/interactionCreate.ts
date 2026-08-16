import { Events, Interaction } from "discord.js";
import { commandsByName } from "../commands";
import { logger } from "../utils/logger";
import { handleTicketTypeSelect, handleTicketFormSubmit, handleTicketButton } from "../tickets/handlers/TicketInteractionHandler";
import { handleAISuggestionButton } from "../tickets/handlers/TicketMessageHandler";
import { TICKET_SELECT_MENU_ID } from "../tickets/panel/TicketPanel";

export const name = Events.InteractionCreate;

export async function execute(interaction: Interaction) {
  try {
    if (interaction.isChatInputCommand()) {
      const command = commandsByName.get(interaction.commandName);
      if (!command) return;
      await command.execute(interaction);
      return;
    }

    if (interaction.isStringSelectMenu() && interaction.customId === TICKET_SELECT_MENU_ID) {
      await handleTicketTypeSelect(interaction);
      return;
    }

    if (interaction.isModalSubmit() && interaction.customId.startsWith("ticket-form:")) {
      await handleTicketFormSubmit(interaction);
      return;
    }

    if (interaction.isButton()) {
      if (interaction.customId.startsWith("ai-suggest-")) {
        await handleAISuggestionButton(interaction);
        return;
      }
      if (interaction.customId.startsWith("ticket-")) {
        await handleTicketButton(interaction);
        return;
      }
    }
  } catch (err) {
    logger.error({ err }, "Fehler bei der Interaktionsverarbeitung");
    if (interaction.isRepliable() && !interaction.replied && !interaction.deferred) {
      await interaction.reply({ content: "Es ist ein Fehler aufgetreten.", ephemeral: true }).catch(() => {});
    }
  }
}
