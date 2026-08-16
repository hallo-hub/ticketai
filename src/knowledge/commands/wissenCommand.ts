import {
  ChatInputCommandInteraction,
  SlashCommandBuilder,
  EmbedBuilder,
} from "discord.js";
import { prisma } from "../../database/client";
import { RAGService } from "../../ai/rag/RAGService";
import { getModelAdapter } from "../../ai/engine/createAIEngine";
import { memberHasPermission, PERMISSIONS } from "../../config/permissions";
import { logAction } from "../../utils/audit";

export const data = new SlashCommandBuilder()
  .setName("wissen")
  .setDescription("Wissensdatenbank verwalten")
  .addSubcommand((sc) =>
    sc
      .setName("add")
      .setDescription("Neuen Wissenseintrag hinzufügen")
      .addStringOption((o) => o.setName("titel").setDescription("Titel").setRequired(true))
      .addStringOption((o) => o.setName("kategorie").setDescription("Kategorie").setRequired(true))
      .addStringOption((o) => o.setName("inhalt").setDescription("Inhalt").setRequired(true))
      .addStringOption((o) => o.setName("tags").setDescription("Tags, kommagetrennt").setRequired(false))
      .addStringOption((o) => o.setName("quelle").setDescription("Quelle").setRequired(false))
  )
  .addSubcommand((sc) =>
    sc
      .setName("bearbeiten")
      .setDescription("Wissenseintrag bearbeiten")
      .addStringOption((o) => o.setName("id").setDescription("Eintrags-ID").setRequired(true))
      .addStringOption((o) => o.setName("inhalt").setDescription("Neuer Inhalt").setRequired(true))
  )
  .addSubcommand((sc) =>
    sc
      .setName("loeschen")
      .setDescription("Wissenseintrag löschen")
      .addStringOption((o) => o.setName("id").setDescription("Eintrags-ID").setRequired(true))
  )
  .addSubcommand((sc) =>
    sc
      .setName("suchen")
      .setDescription("Semantisch in der Wissensdatenbank suchen")
      .addStringOption((o) => o.setName("query").setDescription("Suchanfrage").setRequired(true))
  )
  .addSubcommand((sc) => sc.setName("liste").setDescription("Alle Einträge auflisten"))
  .addSubcommand((sc) =>
    sc
      .setName("info")
      .setDescription("Details zu einem Eintrag")
      .addStringOption((o) => o.setName("id").setDescription("Eintrags-ID").setRequired(true))
  );

export async function execute(interaction: ChatInputCommandInteraction) {
  const member = interaction.member;
  if (!member || !("roles" in member)) return;
  if (!(await memberHasPermission(member as any, interaction.guildId!, PERMISSIONS.KNOWLEDGE_MANAGE))) {
    await interaction.reply({ content: "Du darfst die Wissensdatenbank nicht verwalten.", ephemeral: true });
    return;
  }

  const sub = interaction.options.getSubcommand();
  const rag = new RAGService(getModelAdapter());

  if (sub === "add") {
    const titel = interaction.options.getString("titel", true);
    const kategorie = interaction.options.getString("kategorie", true);
    const inhalt = interaction.options.getString("inhalt", true);
    const tags = (interaction.options.getString("tags") ?? "")
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean);
    const quelle = interaction.options.getString("quelle") ?? undefined;

    const entry = await prisma.knowledgeEntry.create({
      data: { title: titel, category: kategorie, content: inhalt, tags, source: quelle, authorId: interaction.user.id },
    });
    await rag.upsertEmbedding(entry.id, `${titel}\n${inhalt}`);
    await logAction({ guildId: interaction.guildId!, action: "knowledge.entry.created", actorId: interaction.user.id, metadata: { id: entry.id } });

    await interaction.reply({ content: `✅ Wissenseintrag erstellt (ID: \`${entry.id}\`)`, ephemeral: true });
  }

  if (sub === "bearbeiten") {
    const id = interaction.options.getString("id", true);
    const inhalt = interaction.options.getString("inhalt", true);
    const entry = await prisma.knowledgeEntry.update({
      where: { id },
      data: { content: inhalt, version: { increment: 1 } },
    });
    await rag.upsertEmbedding(entry.id, `${entry.title}\n${inhalt}`);
    await logAction({ guildId: interaction.guildId!, action: "knowledge.entry.updated", actorId: interaction.user.id, metadata: { id } });
    await interaction.reply({ content: `✅ Eintrag \`${id}\` aktualisiert (v${entry.version})`, ephemeral: true });
  }

  if (sub === "loeschen") {
    const id = interaction.options.getString("id", true);
    await prisma.knowledgeEntry.delete({ where: { id } });
    await logAction({ guildId: interaction.guildId!, action: "knowledge.entry.deleted", actorId: interaction.user.id, metadata: { id } });
    await interaction.reply({ content: `🗑️ Eintrag \`${id}\` gelöscht`, ephemeral: true });
  }

  if (sub === "suchen") {
    const query = interaction.options.getString("query", true);
    const results = await rag.retrieve(query);
    if (results.length === 0) {
      await interaction.reply({ content: "Keine passenden Einträge gefunden.", ephemeral: true });
      return;
    }
    const embed = new EmbedBuilder()
      .setTitle(`🔎 Suchergebnisse: "${query}"`)
      .setDescription(
        results
          .map((r) => `**${r.title}** (\`${r.id}\`, ${r.category}, ${(r.similarity * 100).toFixed(0)}%)\n${r.content.slice(0, 150)}...`)
          .join("\n\n")
      );
    await interaction.reply({ embeds: [embed], ephemeral: true });
  }

  if (sub === "liste") {
    const entries = await prisma.knowledgeEntry.findMany({ orderBy: { updatedAt: "desc" }, take: 25 });
    const embed = new EmbedBuilder()
      .setTitle("📚 Wissensdatenbank")
      .setDescription(
        entries.length === 0
          ? "Noch keine Einträge."
          : entries.map((e) => `\`${e.id}\` **${e.title}** (${e.category}, v${e.version})`).join("\n")
      );
    await interaction.reply({ embeds: [embed], ephemeral: true });
  }

  if (sub === "info") {
    const id = interaction.options.getString("id", true);
    const entry = await prisma.knowledgeEntry.findUnique({ where: { id } });
    if (!entry) {
      await interaction.reply({ content: "Eintrag nicht gefunden.", ephemeral: true });
      return;
    }
    const embed = new EmbedBuilder()
      .setTitle(entry.title)
      .setDescription(entry.content)
      .addFields(
        { name: "Kategorie", value: entry.category, inline: true },
        { name: "Version", value: String(entry.version), inline: true },
        { name: "Tags", value: entry.tags.join(", ") || "-", inline: true },
        { name: "Quelle", value: entry.source ?? "-", inline: true },
        { name: "Autor", value: `<@${entry.authorId}>`, inline: true }
      );
    await interaction.reply({ embeds: [embed], ephemeral: true });
  }
}
