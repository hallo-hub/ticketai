import { ActionRowBuilder, ModalBuilder, TextInputBuilder, TextInputStyle } from "discord.js";
import type { TicketTypeConfig } from "../../config/ticketTypes";

// Discord Modals erlauben max. 5 Felder -> bei mehr Feldern wird auf mehrere Modals
// (Folge-Modal nach Absenden) aufgeteilt. Für dieses Skeleton: erstes Modal mit bis zu 5 Feldern,
// weitere Felder werden im Ticket-Channel per Follow-up-Modal-Button nachgefragt.
const MAX_FIELDS_PER_MODAL = 5;

export function buildTicketModal(ticketType: TicketTypeConfig, page = 0): ModalBuilder {
  const start = page * MAX_FIELDS_PER_MODAL;
  const fieldsSlice = ticketType.fields.slice(start, start + MAX_FIELDS_PER_MODAL);

  const modal = new ModalBuilder()
    .setCustomId(`ticket-form:${ticketType.key}:${page}`)
    .setTitle(`${ticketType.emoji} ${ticketType.label}`.slice(0, 45));

  for (const field of fieldsSlice) {
    const input = new TextInputBuilder()
      .setCustomId(field.id)
      .setLabel(field.label.slice(0, 45))
      .setStyle(field.type === "paragraph" ? TextInputStyle.Paragraph : TextInputStyle.Short)
      .setRequired(field.required);
    modal.addComponents(new ActionRowBuilder<TextInputBuilder>().addComponents(input));
  }

  return modal;
}

export function hasMoreFormPages(ticketType: TicketTypeConfig, page: number): boolean {
  return (page + 1) * MAX_FIELDS_PER_MODAL < ticketType.fields.length;
}
