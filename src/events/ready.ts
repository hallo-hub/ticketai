import { Client, Events } from "discord.js";
import { logger } from "../utils/logger";
import { getModelAdapter } from "../ai/engine/createAIEngine";

export const name = Events.ClientReady;
export const once = true;

export async function execute(client: Client) {
  logger.info(`Bot eingeloggt als ${client.user?.tag}`);

  const adapter = getModelAdapter();
  const reachable = await adapter.ping();
  if (!reachable) {
    logger.warn(
      "Lokaler KI-Server (Ollama) nicht erreichbar. KI-Funktionen liefern Fehler, bis der lokale Server läuft."
    );
  } else {
    logger.info(`Lokaler KI-Server erreichbar, aktives Modell: ${adapter.modelName}`);
  }
}
