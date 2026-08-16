import type { ModelAdapter, ChatMessage } from "../adapters/ModelAdapter";
import { RAGService } from "../rag/RAGService";
import { TicketMemoryService } from "../memory/TicketMemoryService";
import type { TicketTypeConfig } from "../../config/ticketTypes";

const UNCERTAINTY_MARKER = "[[ESKALATION]]";

const BASE_SYSTEM_PROMPT = `Du bist die Support-KI eines Discord-Roleplay-Servers.
Regeln, an die du dich IMMER hältst:
1. Du erfindest niemals Informationen. Wenn dir Informationen fehlen oder du dir unsicher bist,
   antwortest du NICHT mit einer Vermutung, sondern gibst exakt folgende Antwort:
   "Ich bin mir bei diesem Anliegen anhand der verfügbaren Informationen nicht sicher. Ich möchte dir keine falsche Auskunft geben und leite dein Anliegen deshalb an das Support-Team weiter."
   und fügst danach die Markierung ${UNCERTAINTY_MARKER} an.
2. Du triffst NIEMALS selbst finale Entscheidungen über Sanktionen, Bewerbungen, Anträge oder
   Aufnahmen. Du strukturierst, fasst zusammen und beantwortest Wissensfragen - die Entscheidung
   trifft immer das Team.
3. Vertrauliche oder interne Team-Themen eskalierst du an das High-Team.
4. Du antwortest auf Deutsch, klar, freundlich und präzise.
5. Nutze ausschließlich die dir gegebenen Wissensdatenbank-Auszüge und den Ticket-Verlauf als
   Faktengrundlage - nicht dein allgemeines Vorwissen über Regeln dieses Servers.`;

export interface AIResponse {
  content: string;
  escalated: boolean;
  usedKnowledge: string[]; // IDs der verwendeten Wissenseinträge
  latencyMs: number;
}

export class AIEngine {
  private rag: RAGService;
  private memory: TicketMemoryService;

  constructor(private readonly model: ModelAdapter) {
    this.rag = new RAGService(model);
    this.memory = new TicketMemoryService(model);
  }

  async answer(params: {
    ticketId: string;
    ticketType: TicketTypeConfig;
    userMessage: string;
  }): Promise<AIResponse> {
    const { ticketId, ticketType, userMessage } = params;

    const knowledge = await this.rag.retrieve(userMessage, undefined);
    const contextBlock = this.rag.buildContextBlock(knowledge);
    const memoryContext = await this.memory.buildContextForPrompt(ticketId);

    const messages: ChatMessage[] = [
      { role: "system", content: BASE_SYSTEM_PROMPT },
      {
        role: "system",
        content: `Ticket-Typ: ${ticketType.label}\nDarf die KI hier final entscheiden? ${ticketType.aiMayDecide ? "ja" : "nein - nur unterstützen/strukturieren"}\n\nRelevante Wissensdatenbank-Auszüge:\n${contextBlock}`,
      },
      ...memoryContext,
      { role: "user", content: userMessage },
    ];

    const result = await this.model.chat(messages, { temperature: 0.3, maxTokens: 700 });

    const escalated = result.content.includes(UNCERTAINTY_MARKER);
    const cleanContent = result.content.replace(UNCERTAINTY_MARKER, "").trim();

    await this.memory.recordMessage(ticketId, "user", "user", userMessage);
    await this.memory.recordMessage(ticketId, "ai", "ai", cleanContent);

    return {
      content: cleanContent,
      escalated,
      usedKnowledge: knowledge.map((k) => k.id),
      latencyMs: result.latencyMs,
    };
  }

  /** Für den Assistenz-Modus: KI erstellt nur einen Vorschlag, sendet nichts selbst. */
  async suggest(params: { ticketId: string; ticketType: TicketTypeConfig; userMessage: string }) {
    return this.answer(params); // gleiche Logik, Unterschied liegt im Handler (senden vs. vorschlagen)
  }

  async summarizeTicketForClosing(ticketId: string, ticketType: TicketTypeConfig, transcript: string) {
    const result = await this.model.chat([
      { role: "system", content: BASE_SYSTEM_PROMPT },
      {
        role: "user",
        content: `Erstelle eine Ticket-Zusammenfassung für den Ticket-Typ "${ticketType.label}" nach exakt diesem Format:\n\n📋 Ticket-Zusammenfassung\n\nAnliegen:\n...\n\nWichtige Informationen:\n...\n\nBisheriger Verlauf:\n...\n\nRelevante Regeln:\n...\n\nOffene Fragen:\n...\n\nEmpfehlung:\n...\n\nVerlauf:\n${transcript}`,
      },
    ]);
    return result.content;
  }

  /** Erzeugt einen Lernvorschlag aus einem erfolgreich gelösten Ticket (nur Vorschlag, kein Auto-Learning). */
  async proposeLearningExample(params: { ticketType: TicketTypeConfig; transcript: string }) {
    const result = await this.model.chat([
      {
        role: "system",
        content:
          "Extrahiere aus einem gelösten Support-Ticket EIN generisches Frage-Antwort-Beispiel " +
          "im JSON-Format {\"question\": string, \"idealAnswer\": string, \"category\": string, \"tags\": string[]}. " +
          "Antworte NUR mit validem JSON, keine Erklärung.",
      },
      { role: "user", content: `Ticket-Typ: ${params.ticketType.label}\n\nVerlauf:\n${params.transcript}` },
    ]);
    try {
      return JSON.parse(result.content);
    } catch {
      return null; // ungültiges JSON -> kein Lernvorschlag, kein Absturz
    }
  }
}
