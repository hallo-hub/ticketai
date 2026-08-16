/**
 * Alle konfigurierbaren Berechtigungen (Punkt 21 der Vorgabe).
 * Zuordnung Permission -> Rollen-IDs liegt in GuildConfig.permissionRoles (Json),
 * verwaltet über /ki-config berechtigung setzen. Keine Hardcoded-Rollen-IDs im Code.
 */
export const PERMISSIONS = {
  TICKET_VIEW: "ticket.view",
  TICKET_CLAIM: "ticket.claim",
  TICKET_CLOSE: "ticket.close",
  AI_ENABLE: "ai.enable",
  AI_DISABLE: "ai.disable",
  AI_MODE_CHANGE: "ai.mode.change",
  KNOWLEDGE_MANAGE: "knowledge.manage",
  TRAINING_MANAGE: "training.manage",
  TRAINING_DATA_APPROVE: "training.data.approve",
  MODEL_VERSION_CHANGE: "model.version.change",
  MODEL_ROLLBACK: "model.rollback",
} as const;

export type Permission = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];

import type { GuildMember } from "discord.js";
import { prisma } from "../database/client";

export async function memberHasPermission(
  member: GuildMember,
  guildId: string,
  permission: Permission
): Promise<boolean> {
  if (member.permissions.has("Administrator")) return true;

  const config = await prisma.guildConfig.findUnique({ where: { guildId } });
  if (!config) return false;

  const roleMap = config.permissionRoles as Record<string, string[]>;
  const allowedRoleIds = roleMap?.[permission] ?? [];
  if (allowedRoleIds.length === 0) return false;

  return member.roles.cache.some((role) => allowedRoleIds.includes(role.id));
}
