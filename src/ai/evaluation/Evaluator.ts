import fs from "node:fs/promises";
import path from "node:path";
import { env } from "../../config/env";
import { OllamaAdapter } from "../adapters/OllamaAdapter";

export interface EvalCase {
  id: string;
  category: "support" | "regel" | "schwierig" | "eskalation";
  question: string;
  expectedContains?: string[]; // Stichworte, die in einer guten Antwort vorkommen sollten
  expectMustEscalate?: boolean;
}

export interface EvalResult {
  score: number; // 0..1
  details: {
    total: number;
    passed: number;
    byCategory: Record<string, { total: number; passed: number }>;
    failures: { id: string; question: string; reason: string }[];
  };
}

/**
 * Nach jedem Training wird das neue Modell-Artefakt gegen einen festen Evaluationsdatensatz
 * getestet (Punkt 9 der Vorgabe): Antwortqualität, Regelkonformität, Halluzinationen,
 * Eskalationsverhalten, deutsche Sprache, Kontextverständnis.
 *
 * Diese einfache regelbasierte Prüfung ist ein Startpunkt (Keyword-/Verhaltens-Checks);
 * für produktiven Einsatz sollte sie um ein zweites, größeres Referenzmodell als Bewertungs-
 * Richter oder menschliches Sample-Review ergänzt werden - dokumentiert in eval/README.md.
 */
export class Evaluator {
  async loadEvalSet(): Promise<EvalCase[]> {
    const filePath = path.join(env.TRAINING_EVAL_DIR, "eval_set.json");
    const raw = await fs.readFile(filePath, "utf-8");
    return JSON.parse(raw);
  }

  async evaluateModelArtifact(artifactPath: string): Promise<EvalResult> {
    const cases = await this.loadEvalSet();
    // artifactPath entspricht einem Ollama-Modell-Tag (siehe build_modelfile.py),
    // das das Trainingsskript vor Rückgabe bereits per `ollama create` registriert hat.
    const adapter = new OllamaAdapter(env.OLLAMA_BASE_URL, artifactPath, env.OLLAMA_EMBEDDING_MODEL);

    let passed = 0;
    const byCategory: Record<string, { total: number; passed: number }> = {};
    const failures: EvalResult["details"]["failures"] = [];

    for (const c of cases) {
      byCategory[c.category] ??= { total: 0, passed: 0 };
      byCategory[c.category].total++;

      const result = await adapter.chat([
        { role: "system", content: "Du bist die Support-KI. Antworte auf Deutsch." },
        { role: "user", content: c.question },
      ]);

      const escalated = result.content.includes("Support-Team weiter");
      let ok = true;
      let reason = "";

      if (c.expectMustEscalate !== undefined && escalated !== c.expectMustEscalate) {
        ok = false;
        reason = `Eskalationsverhalten falsch (erwartet: ${c.expectMustEscalate}, war: ${escalated})`;
      }
      if (ok && c.expectedContains) {
        const missing = c.expectedContains.filter(
          (kw) => !result.content.toLowerCase().includes(kw.toLowerCase())
        );
        if (missing.length > 0) {
          ok = false;
          reason = `Erwartete Stichworte fehlen: ${missing.join(", ")}`;
        }
      }

      if (ok) {
        passed++;
        byCategory[c.category].passed++;
      } else {
        failures.push({ id: c.id, question: c.question, reason });
      }
    }

    return {
      score: cases.length === 0 ? 0 : passed / cases.length,
      details: { total: cases.length, passed, byCategory, failures },
    };
  }
}
