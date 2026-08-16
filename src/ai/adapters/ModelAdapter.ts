/**
 * ModelAdapter ist die EINZIGE Schnittstelle, über die die AI Engine mit einem Sprachmodell
 * spricht. Dadurch ist die zugrunde liegende Modell-Laufzeit austauschbar (Ollama, vLLM,
 * llama.cpp-Server, ein zukünftiges eigenes Serving), ohne dass AIEngine, RAG, Memory oder
 * die Ticket-Logik verändert werden müssen.
 *
 * WICHTIG: Jede Implementierung dieses Interfaces MUSS lokal/selbst gehostet sein.
 * Es darf keine Implementierung geben, die eine kommerzielle externe LLM-API
 * (OpenAI/Gemini/Claude/Grok) als Kernfunktion aufruft.
 */

export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface GenerateOptions {
  temperature?: number;
  maxTokens?: number;
  stop?: string[];
}

export interface GenerateResult {
  content: string;
  modelUsed: string;
  promptTokens?: number;
  completionTokens?: number;
  latencyMs: number;
}

export interface EmbeddingResult {
  embedding: number[];
  dimensions: number;
}

export interface ModelAdapter {
  /** Menschlich lesbarer Name der aktuell geladenen Modellversion, z.B. "brp-support-ki:v1.2" */
  readonly modelName: string;

  chat(messages: ChatMessage[], options?: GenerateOptions): Promise<GenerateResult>;

  embed(text: string): Promise<EmbeddingResult>;

  /** Healthcheck gegen den lokalen Inferenz-Server */
  ping(): Promise<boolean>;
}
