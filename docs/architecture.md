# Architektur: Lokales KI-Ticket-System

## 1. Grundprinzip

```
Discord (discord.js v14, TypeScript)
   │
   ▼
Ticket-System (Panel, Kategorien, Formulare, Handler, Permissions)
   │
   ▼
AI Engine  ──────────────────────────────────────────────┐
   │                                                       │
   ├─ Model Adapter (Interface, austauschbar)              │
   │     └─ OllamaAdapter  → lokaler Ollama-Server          │
   │        (läuft mit dem fine-getunten GGUF-Modell)       │
   │                                                       │
   ├─ RAG (pgvector, lokale Embeddings)                    │
   ├─ Ticket-Memory (Kurzzeit + automatische Zusammenfassung)│
   └─ Unsicherheits-/Eskalationslogik                      │
                                                            │
Training (separat, offline, Python) ───────────────────────┘
   │
   ▼
Trainingsdaten (versioniert, teamfreigegeben)
   │
   ▼
QLoRA Fine-Tuning (PEFT/transformers/bitsandbytes)
   │
   ▼
Merge + GGUF-Quantisierung (llama.cpp)
   │
   ▼
Evaluation gegen festen Testdatensatz
   │
   ▼
neue Modellversion → Ollama Modelfile → Deployment (nur wenn nicht schlechter)
```

**Wichtig:** Der Discord-Bot-Prozess ruft niemals eine externe kommerzielle LLM-API auf. Er
spricht ausschließlich über den `ModelAdapter` mit einem lokal/selbst gehosteten Ollama-Server
(kann auf demselben Host oder im eigenen Netz laufen). Internet wird nur für optionale
Funktionen gebraucht (z.B. Discord-API selbst), nicht für die KI-Antwortgenerierung.

## 2. Warum Ollama als Laufzeit-Server (nicht direkt transformers im Bot-Prozess)

- Trennt Inferenz-Last vom Node-Prozess (Stabilität, Skalierung, Neustarts unabhängig)
- Unterstützt GGUF-Quantisierung nativ → läuft auch ohne High-End-GPU (CPU-Fallback)
- Einfaches Modell-Hot-Swapping über `Modelfile`-Versionen → passt zur geforderten
  Modellversionierung/Rollback
- Node.js spricht Ollama über einfache lokale HTTP-Schnittstelle (`http://localhost:11434`)
  an – kein externer Traffic, keine Kosten, keine Abhängigkeit von einem API-Anbieter

Der `ModelAdapter` ist eine Abstraktion: Wenn du später vLLM, llama.cpp-Server oder ein
komplett eigenes Serving nutzen willst, schreibst du nur einen neuen Adapter, ohne
`AIEngine`, RAG, Memory oder Tickets anzufassen.

## 3. Basismodell

| Aspekt | Wahl | Begründung |
|---|---|---|
| Basismodell | `Mistral-7B-Instruct-v0.3` (Apache-2.0) | freie kommerzielle Nutzung, gute Fine-Tuning-Community, solide Deutschkenntnisse |
| Alternative | `LeoLM/leo-mistral-hessianai-7b` | bereits auf deutschen Daten weitertrainiert → oft bessere deutsche Sprachqualität als Ausgangspunkt |
| Kontext | 32k Tokens | genug für Ticket-Memory + RAG-Kontext + System-Wissen |
| Quantisierung (Inferenz) | GGUF Q4_K_M / Q5_K_M | 7B-Modell läuft mit ca. 6–8 GB RAM/VRAM |
| Fine-Tuning-Methode | QLoRA (4-bit NF4), `peft` + `transformers` + `bitsandbytes` | Training auf einer einzelnen 16–24 GB VRAM Consumer-GPU realistisch (z.B. RTX 3090/4080/4090); Full-Fine-Tuning von 7B ist auf Consumer-Hardware NICHT realistisch |
| Embeddings | `intfloat/multilingual-e5-large` (lokal, CPU-fähig) oder Ollama `nomic-embed-text` | mehrsprachig, gute Qualität für semantische Suche auf Deutsch |

Ein vollständiges Pretraining oder Full-Fine-Tuning eines LLMs "from scratch" ist mit
Consumer-/Kleinserver-Hardware nicht realistisch (Punkt 27 der Vorgabe) – deshalb: Open-Source-
Basis + QLoRA-Fine-Tuning + RAG + eigenes Memory + eigene AI-Engine-Logik. Die Kompetenz des
Systems entsteht aus der Kombination, nicht aus einem übergroßen System-Prompt.

## 4. Hardware-Anforderungen (real)

- **Inferenz (Produktivbetrieb):** ab 8 GB RAM/VRAM (CPU-Betrieb möglich, langsamer),
  empfohlen 16 GB VRAM (GPU) für gute Latenz mit mehreren gleichzeitigen Tickets
- **Fine-Tuning (QLoRA, 7B):** 16–24 GB VRAM GPU empfohlen (z.B. RTX 3090/4080/4090, oder
  Cloud-GPU-Miete für einzelne Trainingsläufe), Training läuft NICHT auf dem Discord-Bot-Server
- **Embeddings/RAG:** CPU ausreichend
- **Datenbank:** PostgreSQL + `pgvector`-Extension

## 5. Zwei getrennte Systeme: Training vs. Wissensdatenbank

- **Training** verändert das Modellverhalten selbst (Tonfall, Struktur, wie eskaliert wird,
  wie Formulare zusammengefasst werden) → braucht einen Trainingslauf, um wirksam zu werden.
- **Wissensdatenbank (RAG)** liefert aktuelle Fakten (Regeln, Anforderungen für Waffenschein
  etc.) zur Laufzeit als Kontext, ohne Neu-Training. Änderungen sind sofort wirksam.

## 6. Kontrolliertes Lernen (kein blindes Lernen)

```
Ticket geschlossen
   → KI erzeugt Lernvorschlag (Frage + vorgeschlagene ideale Antwort + Kategorie)
   → landet in Tabelle TrainingSuggestion (Status: PENDING)
   → Teammitglied mit Berechtigung "Trainingsdaten freigeben" prüft über /ki training daten
        ✅ Freigeben  → wird zu TrainingExample (Status: APPROVED, versioniert)
        ✏️ Bearbeiten → Inhalt wird angepasst, dann freigegeben
        ❌ Ablehnen   → Status REJECTED, fließt nie ins Training
   → Trainingsdatensatz = alle APPROVED TrainingExamples der aktuellen Datensatz-Version
   → Trainingslauf wird manuell über /ki training starten ausgelöst (kein Auto-Training)
```

## 7. Deployment-Realität

Die Trainings-Pipeline (Python) läuft als eigenständiges Tool/Skript auf einer Maschine mit
GPU. Der Discord-Bot löst über `/ki training starten` einen Job aus (z.B. Trigger einer lokalen
Queue/Datei/Webhook auf dem Trainings-Host — in diesem Skeleton als CLI-Skript-Aufruf über
einen konfigurierbaren Trainings-Runner abstrahiert, siehe `src/ai/training/`), wartet nicht
synchron, sondern pollt/erhält Status-Updates und aktualisiert `ModelVersion` in der DB.
