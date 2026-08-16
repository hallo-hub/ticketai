# Evaluationsdatensatz

Struktur je Vorgabe (Punkt 9): 100 Supportfragen, 50 Regel-Fragen, 30 schwierige Fälle,
20 Eskalationsfälle. `eval_set.json` enthält aktuell ein Minimalbeispiel je Kategorie als
Vorlage — das Team muss diesen Satz vor dem ersten produktiven Training auf die geforderte
Größe ausbauen (über `/ki training versionen` sichtbar, Pflege aktuell direkt in dieser Datei
oder künftig über einen eigenen `/ki eval` Befehl, siehe TODO in TrainingRunner).

Felder:
- `id`: eindeutige Kennung
- `category`: `support` | `regel` | `schwierig` | `eskalation`
- `question`: Testfrage
- `expectedContains`: optionale Stichworte, die in einer korrekten Antwort vorkommen sollten
- `expectMustEscalate`: bei schwierigen/Eskalationsfällen `true`, wenn die KI korrekt an das
  Team weiterleiten MUSS statt selbst zu antworten

Die aktuelle `Evaluator`-Implementierung ist eine regelbasierte Heuristik (Keyword-Matching +
Eskalationsverhalten). Für belastbarere Qualität empfiehlt sich zusätzlich:
- Stichproben-Review durch das Team vor Produktivsetzung einer neuen Version
- Optional: ein zweites (größeres) lokales Modell als automatischer "Richter" für
  Antwortqualität/Halluzinationen (ebenfalls lokal, kein externer API-Call)
