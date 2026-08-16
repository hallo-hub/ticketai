import { spawn } from "node:child_process";
import { prisma } from "../../database/client";
import { env } from "../../config/env";
import { DatasetManager } from "./DatasetManager";
import { Evaluator } from "../evaluation/Evaluator";

/**
 * Startet einen Trainingslauf NUR wenn ein berechtigtes Teammitglied das explizit über
 * /ki training starten auslöst (kein automatisches Training bei jeder Datenänderung,
 * siehe Punkt 7 der Vorgabe).
 *
 * Diese Klasse triggert das externe Python-Skript (training/scripts/run_finetune.py),
 * das auf einer Maschine mit ausreichend VRAM läuft (siehe docs/architecture.md).
 * Läuft asynchron: der Discord-Bot blockiert nicht auf den Trainingslauf, sondern
 * aktualisiert den ModelVersion-Status, sobald das Skript fertig ist.
 */
export class TrainingRunner {
  private datasetManager = new DatasetManager();
  private evaluator = new Evaluator();

  async startTrainingRun(params: { startedById: string; baseModel: string; hyperparams: Record<string, unknown> }) {
    const currentVersion = await this.datasetManager.getCurrentDatasetVersion();
    if (currentVersion === 0) {
      throw new Error("Kein freigegebener Trainingsdatensatz vorhanden. Erst Lernvorschläge freigeben.");
    }

    const datasetPath = await this.datasetManager.exportDatasetForTraining(currentVersion);

    const existingVersions = await prisma.modelVersion.count();
    const versionLabel = `AI v${Math.floor(existingVersions / 10)}.${existingVersions % 10}`;

    const run = await prisma.modelVersion.create({
      data: {
        versionLabel,
        baseModel: params.baseModel,
        datasetVersion: currentVersion,
        trainingParams: params.hyperparams,
        status: "QUEUED",
        startedById: params.startedById,
      },
    });

    this.executeAsync(run.id, datasetPath, params.baseModel, params.hyperparams).catch(async (err) => {
      await prisma.modelVersion.update({
        where: { id: run.id },
        data: { status: "FAILED", notes: String(err), finishedAt: new Date() },
      });
    });

    return run;
  }

  private async executeAsync(
    runId: string,
    datasetPath: string,
    baseModel: string,
    hyperparams: Record<string, unknown>
  ) {
    await prisma.modelVersion.update({ where: { id: runId }, data: { status: "RUNNING" } });

    const artifactPath = await this.runPythonScript(datasetPath, baseModel, hyperparams, runId);

    await prisma.modelVersion.update({
      where: { id: runId },
      data: { status: "EVALUATING", artifactPath },
    });

    const evalResult = await this.evaluator.evaluateModelArtifact(artifactPath);

    const previousProd = await prisma.modelVersion.findFirst({ where: { isProduction: true } });
    const isBetterOrEqual = !previousProd || evalResult.score >= (previousProd.evalScore ?? 0) - 0.02; // max. 2% Toleranz

    await prisma.modelVersion.update({
      where: { id: runId },
      data: {
        status: "SUCCEEDED",
        evalScore: evalResult.score,
        evalDetails: evalResult.details,
        finishedAt: new Date(),
      },
    });

    if (isBetterOrEqual) {
      // altes Produktivmodell ablösen, neues aktivieren (kein automatisches Deployment bei Verschlechterung)
      await prisma.modelVersion.updateMany({ where: { isProduction: true }, data: { isProduction: false } });
      await prisma.modelVersion.update({ where: { id: runId }, data: { isProduction: true } });
    }
  }

  private runPythonScript(
    datasetPath: string,
    baseModel: string,
    hyperparams: Record<string, unknown>,
    runId: string
  ): Promise<string> {
    return new Promise((resolve, reject) => {
      const args = [
        env.TRAINING_RUNNER_SCRIPT_PATH,
        "--dataset",
        datasetPath,
        "--base-model",
        baseModel,
        "--run-id",
        runId,
        "--hyperparams",
        JSON.stringify(hyperparams),
      ];
      const proc = spawn("python3", args, { stdio: ["ignore", "pipe", "pipe"] });

      let stdout = "";
      proc.stdout.on("data", (d) => (stdout += d.toString()));
      proc.stderr.on("data", (d) => {
        // eslint-disable-next-line no-console
        console.error(`[training ${runId}] ${d.toString()}`);
      });

      proc.on("close", (code) => {
        if (code !== 0) {
          reject(new Error(`Trainingsskript beendete mit Code ${code}`));
          return;
        }
        // Skript gibt als letzte Zeile den Pfad zum fertigen Modell-Artefakt (GGUF) aus
        const lastLine = stdout.trim().split("\n").pop() ?? "";
        resolve(lastLine);
      });
    });
  }

  async rollback(targetVersionId: string, actorId: string) {
    const target = await prisma.modelVersion.findUniqueOrThrow({ where: { id: targetVersionId } });
    if (target.status !== "SUCCEEDED") {
      throw new Error("Nur erfolgreich abgeschlossene Modellversionen können aktiviert werden.");
    }
    await prisma.modelVersion.updateMany({ where: { isProduction: true }, data: { isProduction: false } });
    await prisma.modelVersion.update({
      where: { id: targetVersionId },
      data: { isProduction: true, notes: `Manueller Rollback durch ${actorId}` },
    });
    return target;
  }
}
