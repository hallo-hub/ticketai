import { Client, GatewayIntentBits, Partials } from "discord.js";
import { env } from "./config/env";
import { logger } from "./utils/logger";
import * as readyEvent from "./events/ready";
import * as interactionCreateEvent from "./events/interactionCreate";
import * as messageCreateEvent from "./events/messageCreate";
import { cleanupExpiredTickets, cleanupExpiredTrainingSuggestions } from "./utils/retention";

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
    GatewayIntentBits.GuildMembers,
  ],
  partials: [Partials.Channel],
});

client.once(readyEvent.name, readyEvent.execute);
client.on(interactionCreateEvent.name, interactionCreateEvent.execute);
client.on(messageCreateEvent.name, messageCreateEvent.execute);

// Datenschutz: konfigurierbare Aufbewahrung/Löschung (Punkt 23), täglich prüfen
setInterval(() => {
  cleanupExpiredTickets().catch((err) => logger.error({ err }, "Cleanup fehlgeschlagen"));
  cleanupExpiredTrainingSuggestions(env.TRAINING_DATA_RETENTION_DAYS).catch((err) =>
    logger.error({ err }, "Cleanup Trainingsdaten fehlgeschlagen")
  );
}, 24 * 60 * 60 * 1000);

client.login(env.DISCORD_TOKEN).catch((err) => {
  logger.error({ err }, "Login fehlgeschlagen");
  process.exit(1);
});
