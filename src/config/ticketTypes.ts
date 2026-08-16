/**
 * Zentrale, datengetriebene Definition aller 11 Ticket-Typen.
 * Discord-Kategorie-IDs werden NICHT hier hartcodiert, sondern pro Guild in
 * GuildConfig.categoryChannelIds gespeichert und über /ki-config kategorie setzen verwaltet.
 * Dieses Objekt definiert nur die fachliche Struktur (Label, Icon, Formularfelder, KI-Verhalten).
 */

export type FieldType = "short" | "paragraph" | "select";

export interface TicketFormField {
  id: string;
  label: string;
  type: FieldType;
  required: boolean;
  options?: string[]; // für "select"
}

export interface TicketTypeConfig {
  key:
    | "HIGH_TEAM"
    | "ALLGEMEINER_SUPPORT"
    | "TEAM_BESCHWERDE"
    | "WAFFENSCHEIN"
    | "CREATOR"
    | "PARTNERSCHAFT"
    | "TEAM_BEWERBUNG"
    | "ENTBANNUNGSANTRAG"
    | "REPORT"
    | "EINSPRUCH"
    | "FRAKTION";
  label: string; // Dropdown-Label
  emoji: string;
  categoryName: string; // Anzeige-Name der Discord-Kategorie
  description: string;
  defaultAiMode: "AI_ONLY" | "TEAM_ONLY" | "ASSIST";
  // KI darf niemals selbst final entscheiden bei diesen Typen -> nur strukturieren/zusammenfassen
  aiMayDecide: boolean;
  fields: TicketFormField[];
  preSelect?: { id: string; label: string; options: string[] }; // z.B. Kleiner/Großer Waffenschein
}

export const TICKET_TYPES: TicketTypeConfig[] = [
  {
    key: "HIGH_TEAM",
    label: "Fragen an das High-Team",
    emoji: "🎫",
    categoryName: "🎫 HIGH-TEAM",
    description: "Stelle allgemeine oder wichtige Fragen direkt an das High-Team.",
    defaultAiMode: "ASSIST",
    aiMayDecide: false,
    fields: [{ id: "anliegen", label: "Worum geht es?", type: "paragraph", required: true }],
  },
  {
    key: "ALLGEMEINER_SUPPORT",
    label: "Allgemeiner Support",
    emoji: "🛠️",
    categoryName: "🛠️ ALLGEMEINER-SUPPORT",
    description: "Stelle allgemeine Fragen an das Team!",
    defaultAiMode: "AI_ONLY",
    aiMayDecide: false,
    fields: [{ id: "frage", label: "Deine Frage", type: "paragraph", required: true }],
  },
  {
    key: "TEAM_BESCHWERDE",
    label: "Team-Beschwerde",
    emoji: "⚠️",
    categoryName: "⚠️ TEAM-BESCHWERDEN",
    description: "Mache eine Beschwerde gegen einen Teamler!",
    defaultAiMode: "ASSIST",
    aiMayDecide: false,
    fields: [
      { id: "betroffenerTeamler", label: "Betroffener Teamler", type: "short", required: true },
      { id: "vorfall", label: "Vorfall", type: "short", required: true },
      { id: "zeitpunkt", label: "Zeitpunkt", type: "short", required: true },
      { id: "beschreibung", label: "Beschreibung", type: "paragraph", required: true },
      { id: "beweise", label: "Beweise", type: "paragraph", required: false },
      { id: "weitereInfos", label: "Weitere Informationen", type: "paragraph", required: false },
    ],
  },
  {
    key: "WAFFENSCHEIN",
    label: "Waffenschein",
    emoji: "🔫",
    categoryName: "🔫 WAFFENSCHEIN",
    description: "Beantrage einen Kleinen oder einen Großen Schein!",
    defaultAiMode: "ASSIST",
    aiMayDecide: false,
    preSelect: {
      id: "scheinTyp",
      label: "Welchen Schein möchtest du beantragen?",
      options: ["Kleiner Waffenschein", "Großer Waffenschein"],
    },
    // Konkrete Anforderungsfelder kommen zur Laufzeit aus der Wissensdatenbank (RAG),
    // hier nur die Basisangaben:
    fields: [
      { id: "name", label: "Name (Roleplay)", type: "short", required: true },
      { id: "begruendung", label: "Begründung", type: "paragraph", required: true },
    ],
  },
  {
    key: "CREATOR",
    label: "Creator",
    emoji: "🎥",
    categoryName: "🎥 CREATOR",
    description: "Mache eine Bewerbung zum Content Creator!",
    defaultAiMode: "ASSIST",
    aiMayDecide: false,
    fields: [
      { id: "discordName", label: "Discord-Name", type: "short", required: true },
      { id: "robloxName", label: "Roblox-Name", type: "short", required: true },
      { id: "plattform", label: "Plattform", type: "short", required: true },
      { id: "profil", label: "Profil/Kanal", type: "short", required: true },
      { id: "reichweite", label: "Reichweite", type: "short", required: true },
      { id: "erfahrungen", label: "Erfahrungen", type: "paragraph", required: false },
      { id: "motivation", label: "Motivation", type: "paragraph", required: true },
    ],
  },
  {
    key: "PARTNERSCHAFT",
    label: "Partnerschaft",
    emoji: "🤝",
    categoryName: "🤝 PARTNERSCHAFT",
    description: "Beantrage eine Partnerschaft mit deinem Server!",
    defaultAiMode: "ASSIST",
    aiMayDecide: false,
    fields: [
      { id: "servername", label: "Servername", type: "short", required: true },
      { id: "besitzer", label: "Besitzer", type: "short", required: true },
      { id: "mitgliederzahl", label: "Mitgliederzahl", type: "short", required: true },
      { id: "einladung", label: "Einladung", type: "short", required: true },
      { id: "serverart", label: "Serverart", type: "short", required: true },
      { id: "beschreibung", label: "Beschreibung", type: "paragraph", required: true },
      { id: "grund", label: "Grund für Partnerschaft", type: "paragraph", required: true },
      { id: "ansprechpartner", label: "Ansprechpartner", type: "short", required: true },
    ],
  },
  {
    key: "TEAM_BEWERBUNG",
    label: "Team Bewerbung",
    emoji: "👥",
    categoryName: "👥 TEAM-BEWERBUNGEN",
    description: "Bewirb dich für das Team!",
    defaultAiMode: "ASSIST",
    aiMayDecide: false,
    fields: [
      { id: "discordName", label: "Discord-Name", type: "short", required: true },
      { id: "bereich", label: "Gewünschter Bereich", type: "short", required: true },
      { id: "erfahrungen", label: "Erfahrungen", type: "paragraph", required: false },
      { id: "motivation", label: "Motivation", type: "paragraph", required: true },
      { id: "staerken", label: "Stärken", type: "paragraph", required: true },
      { id: "schwaechen", label: "Schwächen", type: "paragraph", required: true },
      { id: "verfuegbarkeit", label: "Verfügbarkeit", type: "short", required: true },
      { id: "weitereInfos", label: "Weitere Informationen", type: "paragraph", required: false },
    ],
  },
  {
    key: "ENTBANNUNGSANTRAG",
    label: "Entbannungsantrag",
    emoji: "🔓",
    categoryName: "🔓 ENTBANNUNGSANTRÄGE",
    description: "Stelle einen Entbannungsantrag!",
    defaultAiMode: "ASSIST",
    aiMayDecide: false,
    fields: [
      { id: "discordName", label: "Discord-Name", type: "short", required: true },
      { id: "robloxName", label: "Roblox-Name", type: "short", required: true },
      { id: "bannGrund", label: "Bann-Grund", type: "short", required: true },
      { id: "datum", label: "Datum", type: "short", required: true },
      { id: "begruendung", label: "Begründung", type: "paragraph", required: true },
      { id: "warumAufheben", label: "Warum sollte der Bann aufgehoben werden?", type: "paragraph", required: true },
      { id: "beweise", label: "Beweise", type: "paragraph", required: false },
      { id: "weitereInfos", label: "Weitere Informationen", type: "paragraph", required: false },
    ],
  },
  {
    key: "REPORT",
    label: "Report",
    emoji: "🚨",
    categoryName: "🚨 REPORTS",
    description: "Melde einen Verstoß!",
    defaultAiMode: "ASSIST",
    aiMayDecide: false,
    fields: [
      { id: "gemeldeterUser", label: "Gemeldeter User", type: "short", required: true },
      { id: "vorfall", label: "Vorfall", type: "short", required: true },
      { id: "zeitpunkt", label: "Zeitpunkt", type: "short", required: true },
      { id: "beschreibung", label: "Beschreibung", type: "paragraph", required: true },
      { id: "beweise", label: "Beweise", type: "paragraph", required: false },
    ],
  },
  {
    key: "EINSPRUCH",
    label: "Einspruch",
    emoji: "⚖️",
    categoryName: "⚖️ EINSPRÜCHE",
    description: "Lege Einspruch gegen eine Sanktion ein!",
    defaultAiMode: "ASSIST",
    aiMayDecide: false,
    preSelect: {
      id: "sanktionsTyp",
      label: "Gegen welche Sanktion legst du Einspruch ein?",
      options: ["Bann", "Kick", "Timeout", "Team-Kick", "Team-Warn", "Sonstige Sanktion"],
    },
    fields: [
      { id: "betroffenePerson", label: "Betroffene Person", type: "short", required: true },
      { id: "urspruenglicheSanktion", label: "Ursprüngliche Sanktion", type: "short", required: true },
      { id: "begruendung", label: "Begründung", type: "paragraph", required: true },
      { id: "beweise", label: "Beweise", type: "paragraph", required: false },
      { id: "weitereInfos", label: "Weitere Informationen", type: "paragraph", required: false },
    ],
  },
  {
    key: "FRAKTION",
    label: "Fraktion beantragen",
    emoji: "🏢",
    categoryName: "🏢 FRAKTIONEN",
    description: "Beantrage eine neue Fraktion!",
    defaultAiMode: "ASSIST",
    aiMayDecide: false,
    fields: [
      { id: "fraktionsname", label: "Fraktionsname", type: "short", required: true },
      { id: "leitung", label: "Leitung", type: "short", required: true },
      { id: "mitglieder", label: "Mitglieder", type: "paragraph", required: true },
      { id: "konzept", label: "Konzept", type: "paragraph", required: true },
      { id: "ziele", label: "Ziele", type: "paragraph", required: true },
      { id: "bereich", label: "Gewünschter Bereich", type: "short", required: true },
      { id: "begruendung", label: "Begründung", type: "paragraph", required: true },
      { id: "weitereInfos", label: "Weitere Informationen", type: "paragraph", required: false },
    ],
  },
];

export function getTicketTypeConfig(key: string): TicketTypeConfig | undefined {
  return TICKET_TYPES.find((t) => t.key === key);
}
