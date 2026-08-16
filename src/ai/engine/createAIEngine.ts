import { env } from "../../config/env";
import { OllamaAdapter } from "../adapters/OllamaAdapter";
import { AIEngine } from "./AIEngine";
import type { ModelAdapter } from "../adapters/ModelAdapter";

let cachedEngine: AIEngine | null = null;
let cachedAdapter: ModelAdapter | null = null;

export function getModelAdapter(): ModelAdapter {
  if (!cachedAdapter) {
    // Einziger Ort, an dem die konkrete lokale Modell-Implementierung gewählt wird.
    // Austausch auf einen anderen lokalen Server = hier eine andere Adapter-Klasse einsetzen.
    cachedAdapter = new OllamaAdapter(env.OLLAMA_BASE_URL, env.OLLAMA_MODEL, env.OLLAMA_EMBEDDING_MODEL);
  }
  return cachedAdapter;
}

export function getAIEngine(): AIEngine {
  if (!cachedEngine) {
    cachedEngine = new AIEngine(getModelAdapter());
  }
  return cachedEngine;
}
