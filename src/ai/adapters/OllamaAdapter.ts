import { request } from "undici";
import type {
  ChatMessage,
  EmbeddingResult,
  GenerateOptions,
  GenerateResult,
  ModelAdapter,
} from "./ModelAdapter";

/**
 * Spricht mit einem SELBST GEHOSTETEN Ollama-Server (z.B. auf demselben Host,
 * im eigenen Netzwerk oder auf einem eigenen GPU-Server). Kein Traffic zu einem
 * externen kommerziellen API-Anbieter, keine API-Kosten, kein Internet nötig,
 * solange der Ollama-Server lokal erreichbar ist.
 *
 * Das jeweils geladene Modell (inkl. Fine-Tuning-Version) wird über ein Ollama
 * "Modelfile" pro ModelVersion definiert (siehe training/scripts/build_modelfile.py)
 * und per `ollama create <tag> -f Modelfile` deployt. Der Tag entspricht der
 * ModelVersion.versionLabel, damit Rollback = einfach einen anderen Tag ansprechen.
 */
export class OllamaAdapter implements ModelAdapter {
  constructor(
    private readonly baseUrl: string,
    private readonly chatModel: string,
    private readonly embeddingModel: string
  ) {}

  get modelName(): string {
    return this.chatModel;
  }

  async chat(messages: ChatMessage[], options: GenerateOptions = {}): Promise<GenerateResult> {
    const start = Date.now();

    const res = await request(`${this.baseUrl}/api/chat`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        model: this.chatModel,
        messages,
        stream: false,
        options: {
          temperature: options.temperature ?? 0.3,
          num_predict: options.maxTokens ?? 512,
          stop: options.stop,
        },
      }),
    });

    if (res.statusCode >= 400) {
      const body = await res.body.text();
      throw new Error(`Ollama chat fehlgeschlagen (${res.statusCode}): ${body}`);
    }

    const data = (await res.body.json()) as any;
    const latencyMs = Date.now() - start;

    return {
      content: data.message?.content ?? "",
      modelUsed: this.chatModel,
      promptTokens: data.prompt_eval_count,
      completionTokens: data.eval_count,
      latencyMs,
    };
  }

  async embed(text: string): Promise<EmbeddingResult> {
    const res = await request(`${this.baseUrl}/api/embeddings`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ model: this.embeddingModel, prompt: text }),
    });

    if (res.statusCode >= 400) {
      const body = await res.body.text();
      throw new Error(`Ollama embed fehlgeschlagen (${res.statusCode}): ${body}`);
    }

    const data = (await res.body.json()) as any;
    const embedding: number[] = data.embedding ?? [];
    return { embedding, dimensions: embedding.length };
  }

  async ping(): Promise<boolean> {
    try {
      const res = await request(`${this.baseUrl}/api/tags`, { method: "GET" });
      return res.statusCode === 200;
    } catch {
      return false;
    }
  }
}
