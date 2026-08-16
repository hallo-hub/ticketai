import { Events, Message } from "discord.js";
import { handleTicketMessage } from "../tickets/handlers/TicketMessageHandler";
import { logger } from "../utils/logger";

export const name = Events.MessageCreate;

export async function execute(message: Message) {
  try {
    await handleTicketMessage(message);
  } catch (err) {
    logger.error({ err }, "Fehler bei der Nachrichtenverarbeitung");
  }
}
