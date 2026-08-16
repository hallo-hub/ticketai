import { REST, Routes } from "discord.js";
import { env } from "./config/env";
import { commands } from "./commands";

async function deploy() {
  const rest = new REST().setToken(env.DISCORD_TOKEN);
  const body = commands.map((c) => c.data.toJSON());

  await rest.put(Routes.applicationGuildCommands(env.DISCORD_CLIENT_ID, env.DISCORD_GUILD_ID), { body });
  // eslint-disable-next-line no-console
  console.log(`${commands.length} Slash-Commands registriert.`);
}

deploy().catch((err) => {
  // eslint-disable-next-line no-console
  console.error(err);
  process.exit(1);
});
