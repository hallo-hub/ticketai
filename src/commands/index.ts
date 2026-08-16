import type { ChatInputCommandInteraction, SlashCommandBuilder, SlashCommandSubcommandsOnlyBuilder } from "discord.js";
import * as panelCommand from "./panelCommand";
import * as kiConfigCommand from "./kiConfigCommand";
import * as kiTrainingCommand from "./kiTrainingCommand";
import * as wissenCommand from "../knowledge/commands/wissenCommand";

export interface Command {
  data: SlashCommandBuilder | SlashCommandSubcommandsOnlyBuilder | any;
  execute: (interaction: ChatInputCommandInteraction) => Promise<void>;
}

export const commands: Command[] = [panelCommand, kiConfigCommand, kiTrainingCommand, wissenCommand];

export const commandsByName = new Map(commands.map((c) => [c.data.name, c]));
