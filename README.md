# Lokales KI-Ticket-System

Discord-Support-/Ticket-System mit einer **selbst gehosteten, fine-tunebaren** Support-KI.
Kein Gemini/OpenAI/Claude/Grok als Kernfunktion — siehe `docs/architecture.md` für die
vollständige technische Begründung.

## Setup

### 1. Voraussetzungen

- Node.js 20+
- PostgreSQL 15+ mit `pgvector`-Extension
- [Ollama](https://ollama.com) lokal installiert (auf demselben Host oder im eigenen Netz)
- Für Fine-Tuning: separate Maschine mit GPU (16–24 GB VRAM empfohlen), Python 3.10+

### 2. Bot installieren

```bash
npm install
cp .env.example .env   # ausfüllen: DISCORD_TOKEN, DATABASE_URL, OLLAMA_BASE_URL, ...
npx prisma migrate dev --name init
npm run prisma:generate
npm run deploy-commands   # registriert Slash-Commands in deiner Guild
npm run dev               # oder: npm run build && npm start
```

### 3. Lokales Basismodell vorbereiten (Ollama)

```bash
ollama pull mistral:7b-instruct-v0.3-q4_K_M
ollama pull nomic-embed-text
ollama cp mistral:7b-instruct-v0.3-q4_K_M brp-support-ki:latest
```

`OLLAMA_MODEL=brp-support-ki:latest` und `OLLAMA_EMBEDDING_MODEL=nomic-embed-text` in `.env`
setzen. Der Bot funktioniert ab hier bereits vollständig lokal (RAG, Ticket-System, Memory) —
noch ohne eigenes Fine-Tuning, das kommt über `/ki training starten`, sobald genug freigegebene
Trainingsbeispiele vorhanden sind.

### 4. Fine-Tuning-Umgebung (separater GPU-Host)

```bash
cd training/scripts
pip install -r requirements.txt --break-system-packages
```

Das Skript `run_finetune.py` wird vom Bot per `TRAINING_RUNNER_SCRIPT_PATH` aufgerufen (aktuell
als lokaler Prozessaufruf; für einen getrennten GPU-Host: den Aufruf in
`src/ai/training/TrainingRunner.ts` gegen einen Remote-Trigger (SSH/Webhook/Queue) austauschen —
das Interface bleibt gleich).

## Erste Schritte im Discord-Server

1. `/ki-config kategorie` für jeden der 11 Ticket-Typen die passende Discord-Kategorie setzen
2. `/ki-config berechtigung` Rollen für alle Berechtigungen aus `src/config/permissions.ts` vergeben
3. `/panel` in dem Kanal ausführen, in dem das Support-Center-Dropdown erscheinen soll
4. `/wissen add` erste Wissenseinträge anlegen (Serverregeln, Waffenschein-Anforderungen, ...)
5. Tickets bearbeiten lassen → beim Schließen entstehen automatisch Lernvorschläge
6. `/ki training daten` prüfen und freigeben
7. Ab genug freigegebenen Beispielen: `/ki training starten`

## Projektstruktur

Siehe `docs/architecture.md` Abschnitt 1 sowie die Ordnerstruktur unter `src/`:

```
src/
├── ai/          Model Adapter, AI Engine, RAG, Memory, Training, Evaluation
├── tickets/      Panel, Formulare, Kategorien-Zuordnung, Handler
├── knowledge/    Wissensdatenbank-Kommandos
├── commands/     Discord Slash-Commands
├── events/       Discord.js Event-Handler
├── config/       Ticket-Typ-Definitionen, Permissions, Env
├── database/     Prisma Client
└── utils/        Logging, Audit, Rate-Limiting, Datenschutz/Retention
training/         Python Fine-Tuning-Pipeline + Evaluationsdatensatz
```

## Was in diesem Gerüst vollständig lauffähig ist

- Ticket-Panel, Ticket-Erstellung mit konfigurierbaren Kategorien, Formulare, Ticket-Interface
  mit allen Buttons, drei KI-Modi, Übernahme/Schließen, Zusammenfassung
- AI Engine mit RAG (pgvector), Ticket-Memory mit automatischer Zusammenfassung,
  Eskalationslogik bei Unsicherheit
- Wissensdatenbank-Kommandos inkl. semantischer Suche
- Kontrollierter Lernzyklus (Lernvorschlag → Freigabe → versionierter Datensatz)
- Trainings-Dashboard (`/ki training ...`), Modellversionierung, Rollback
- Rate-Limiting, Audit-Logging, konfigurierbare Datenaufbewahrung/Löschung

## Was bewusst als Gerüst/Platzhalter ausgeführt ist (und warum)

- Der **eigentliche QLoRA-Trainingscode** in `run_finetune.py` ist ausführlich dokumentiert,
  aber als Gerüst gehalten, da der lauffähige Code von der konkret installierten
  Hardware/Bibliotheksversion auf deinem GPU-Host abhängt (transformers/peft/bitsandbytes-
  Versionen ändern sich häufig) — die Struktur, Datenvalidierung und der Übergabevertrag an
  den Bot sind vollständig.
- Der **Evaluator** ist eine regelbasierte Heuristik als Startpunkt (Punkt 9), keine vollständige
  automatisierte Qualitätsbewertung — echte Sprachqualität/Halluzinationsprüfung sollte um
  Team-Stichproben oder ein zweites lokales Modell als Bewertungsinstanz ergänzt werden.
- **Mehrseitige Formulare** (>5 Felder) zeigen aktuell einen Hinweis statt eines automatischen
  Folge-Modals, da Discord `showModal` nur als direkte Antwort auf eine Interaktion erlaubt —
  ein Button "Weiter" vor dem zweiten Modal ist der nächste Ausbauschritt.
