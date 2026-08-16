import { ChatInputCommandInteraction, SlashCommandBuilder, EmbedBuilder } from "discord.js";
import { prisma } from "../database/client";
import { DatasetManager } from "../ai/training/DatasetManager";
import { TrainingRunner } from "../ai/training/TrainingRunner";
import { memberHasPermission, PERMISSIONS } from "../config/permissions";
import { logAction } from "../utils/audit";

const datasetManager = new DatasetManager();
const trainingRunner = new TrainingRunner();

export const data = new SlashCommandBuilder()
  .setName("ki")
  .setDescription("KI-Verwaltung")
  .addSubcommandGroup((group) =>
    group
      .setName("training")
      .setDescription("Trainings-Dashboard")
      .addSubcommand((sc) => sc.setName("daten").setDescription("Offene Lernvorschläge anzeigen"))
      .addSubcommand((sc) =>
        sc
          .setName("hinzufuegen")
          .setDescription("Lernvorschlag manuell hinzufügen")
          .addStringOption((o) => o.setName("frage").setDescription("Frage").setRequired(true))
          .addStringOption((o) => o.setName("antwort").setDescription("Ideale Antwort").setRequired(true))
          .addStringOption((o) => o.setName("kategorie").setDescription("Kategorie").setRequired(true))
      )
      .addSubcommand((sc) =>
        sc
          .setName("freigeben")
          .setDescription("Lernvorschlag freigeben")
          .addStringOption((o) => o.setName("id").setDescription("Vorschlags-ID").setRequired(true))
          .addStringOption((o) => o.setName("bearbeitete_antwort").setDescription("Optional: Antwort vor Freigabe anpassen").setRequired(false))
      )
      .addSubcommand((sc) =>
        sc
          .setName("entfernen")
          .setDescription("Lernvorschlag ablehnen")
          .addStringOption((o) => o.setName("id").setDescription("Vorschlags-ID").setRequired(true))
      )
      .addSubcommand((sc) => sc.setName("status").setDescription("Status laufender/letzter Trainingsläufe"))
      .addSubcommand((sc) => sc.setName("versionen").setDescription("Alle Modellversionen auflisten"))
      .addSubcommand((sc) =>
        sc
          .setName("starten")
          .setDescription("Neuen Trainingslauf starten (manuell, nie automatisch)")
          .addStringOption((o) => o.setName("basismodell").setDescription("z.B. mistral-7b-instruct-v0.3").setRequired(true))
      )
      .addSubcommand((sc) =>
        sc
          .setName("rollback")
          .setDescription("Zu einer vorherigen Modellversion zurückkehren")
          .addStringOption((o) => o.setName("version_id").setDescription("ModelVersion-ID").setRequired(true))
      )
  );

export async function execute(interaction: ChatInputCommandInteraction) {
  const sub = interaction.options.getSubcommand();
  const member = interaction.member;
  if (!member || !("roles" in member)) return;
  const guildId = interaction.guildId!;

  const requiresApprove = ["daten", "freigeben", "entfernen"].includes(sub);
  const requiresManage = ["hinzufuegen", "status", "versionen", "starten"].includes(sub);
  const requiresRollback = sub === "rollback";

  if (requiresApprove && !(await memberHasPermission(member as any, guildId, PERMISSIONS.TRAINING_DATA_APPROVE))) {
    return interaction.reply({ content: "Du darfst keine Trainingsdaten freigeben.", ephemeral: true });
  }
  if (requiresManage && !(await memberHasPermission(member as any, guildId, PERMISSIONS.TRAINING_MANAGE))) {
    return interaction.reply({ content: "Du darfst das Training nicht verwalten.", ephemeral: true });
  }
  if (requiresRollback && !(await memberHasPermission(member as any, guildId, PERMISSIONS.MODEL_ROLLBACK))) {
    return interaction.reply({ content: "Du darfst keinen Modell-Rollback durchführen.", ephemeral: true });
  }

  if (sub === "daten") {
    const pending = await datasetManager.listPending();
    const embed = new EmbedBuilder()
      .setTitle("📋 Offene Lernvorschläge")
      .setDescription(
        pending.length === 0
          ? "Keine offenen Vorschläge."
          : pending
              .map((p) => `\`${p.id}\` **[${p.category}]** ${p.question.slice(0, 80)}\n→ ${p.suggestedAnswer.slice(0, 120)}...`)
              .join("\n\n")
      );
    await interaction.reply({ embeds: [embed], ephemeral: true });
  }

  if (sub === "hinzufuegen") {
    const frage = interaction.options.getString("frage", true);
    const antwort = interaction.options.getString("antwort", true);
    const kategorie = interaction.options.getString("kategorie", true);
    const suggestion = await datasetManager.createSuggestion({
      ticketId: undefined as any,
      question: frage,
      suggestedAnswer: antwort,
      category: kategorie,
      tags: [],
    });
    await interaction.reply({ content: `✅ Lernvorschlag erstellt (ID: \`${suggestion.id}\`) - benötigt noch Freigabe.`, ephemeral: true });
  }

  if (sub === "freigeben") {
    const id = interaction.options.getString("id", true);
    const editedAnswer = interaction.options.getString("bearbeitete_antwort") ?? undefined;
    const example = await datasetManager.approve(id, interaction.user.id, editedAnswer);
    await logAction({ guildId, action: "training.data.approved", actorId: interaction.user.id, metadata: { suggestionId: id, exampleId: example.id } });
    await interaction.reply({ content: `✅ Freigegeben als Trainingsbeispiel \`${example.id}\` (Datensatz-Version ${example.datasetVersion})`, ephemeral: true });
  }

  if (sub === "entfernen") {
    const id = interaction.options.getString("id", true);
    await datasetManager.reject(id, interaction.user.id);
    await logAction({ guildId, action: "training.data.rejected", actorId: interaction.user.id, metadata: { suggestionId: id } });
    await interaction.reply({ content: `❌ Lernvorschlag \`${id}\` abgelehnt.`, ephemeral: true });
  }

  if (sub === "status") {
    const runs = await prisma.modelVersion.findMany({ orderBy: { startedAt: "desc" }, take: 5 });
    const embed = new EmbedBuilder()
      .setTitle("⚙️ Trainingsläufe (letzte 5)")
      .setDescription(
        runs.length === 0
          ? "Noch kein Trainingslauf gestartet."
          : runs
              .map(
                (r) =>
                  `**${r.versionLabel}** – ${r.status}${r.evalScore != null ? ` (Score: ${(r.evalScore * 100).toFixed(1)}%)` : ""}${r.isProduction ? " 🟢 PRODUKTIV" : ""}`
              )
              .join("\n")
      );
    await interaction.reply({ embeds: [embed], ephemeral: true });
  }

  if (sub === "versionen") {
    const versions = await prisma.modelVersion.findMany({ orderBy: { startedAt: "desc" }, take: 15 });
    const embed = new EmbedBuilder()
      .setTitle("🗂️ Modellversionen")
      .setDescription(
        versions
          .map(
            (v) =>
              `\`${v.id}\` **${v.versionLabel}** (Datensatz v${v.datasetVersion}) - ${v.status}${v.isProduction ? " 🟢" : ""}`
          )
          .join("\n") || "Keine Versionen vorhanden."
      );
    await interaction.reply({ embeds: [embed], ephemeral: true });
  }

  if (sub === "starten") {
    const basismodell = interaction.options.getString("basismodell", true);
    try {
      const run = await trainingRunner.startTrainingRun({
        startedById: interaction.user.id,
        baseModel: basismodell,
        hyperparams: { epochs: 3, learning_rate: 2e-4, lora_r: 16, lora_alpha: 32, batch_size: 2 },
      });
      await logAction({ guildId, action: "training.run.started", actorId: interaction.user.id, metadata: { runId: run.id } });
      await interaction.reply({
        content: `🚀 Trainingslauf **${run.versionLabel}** gestartet (läuft asynchron auf dem Trainings-Host). Status mit \`/ki training status\` prüfen.`,
        ephemeral: true,
      });
    } catch (err) {
      await interaction.reply({ content: `Fehler: ${(err as Error).message}`, ephemeral: true });
    }
  }

  if (sub === "rollback") {
    const versionId = interaction.options.getString("version_id", true);
    try {
      const target = await trainingRunner.rollback(versionId, interaction.user.id);
      await logAction({ guildId, action: "model.rollback", actorId: interaction.user.id, metadata: { versionId } });
      await interaction.reply({ content: `↩️ Rollback auf **${target.versionLabel}** durchgeführt - jetzt produktiv.`, ephemeral: true });
    } catch (err) {
      await interaction.reply({ content: `Fehler: ${(err as Error).message}`, ephemeral: true });
    }
  }
}
