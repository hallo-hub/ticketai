#!/usr/bin/env python3
"""
QLoRA-Fine-Tuning für das lokale Support-Modell.

Läuft auf einer eigenen Maschine mit ausreichend VRAM (empfohlen 16-24 GB), NICHT auf dem
Discord-Bot-Server. Wird vom Node.js-Prozess (TrainingRunner.ts) über einen Subprozess-Aufruf
getriggert. Gibt am Ende als letzte stdout-Zeile den Ollama-Modell-Tag des fertigen,
deploybaren Artefakts aus - das ist der Vertrag mit TrainingRunner.ts.

Pipeline:
  1. Trainingsdatensatz laden (JSONL: {instruction, output, category, tags})
  2. Datenbereinigung + Validierung
  3. Tokenisierung
  4. QLoRA-Fine-Tuning (4-bit NF4, PEFT LoRA-Adapter) auf dem Basismodell
  5. Adapter mergen
  6. Export nach GGUF (via llama.cpp convert-Skript, extern aufgerufen)
  7. Ollama-Modelfile erzeugen + `ollama create` registrieren
  8. Modell-Tag ausgeben

Benötigte Pakete (requirements.txt): transformers, peft, bitsandbytes, torch, datasets, trl
Dieses Skript ist bewusst als lesbares Gerüst gehalten, kein Blackbox-Aufruf einer externen API.
"""

import argparse
import json
import subprocess
import sys
from pathlib import Path


def load_and_validate_dataset(path: str) -> list[dict]:
    examples = []
    with open(path, "r", encoding="utf-8") as f:
        for line_no, line in enumerate(f, 1):
            line = line.strip()
            if not line:
                continue
            try:
                row = json.loads(line)
            except json.JSONDecodeError as e:
                print(f"[WARN] Zeile {line_no} ungültiges JSON, übersprungen: {e}", file=sys.stderr)
                continue

            if not row.get("instruction") or not row.get("output"):
                print(f"[WARN] Zeile {line_no} fehlt instruction/output, übersprungen", file=sys.stderr)
                continue
            if len(row["output"]) < 5:
                print(f"[WARN] Zeile {line_no} Antwort zu kurz, übersprungen", file=sys.stderr)
                continue

            examples.append(row)

    if len(examples) < 10:
        raise ValueError(
            f"Nur {len(examples)} valide Trainingsbeispiele gefunden - für ein sinnvolles "
            "Fine-Tuning werden deutlich mehr freigegebene Beispiele benötigt."
        )
    return examples


def format_as_chat_template(examples: list[dict]) -> list[dict]:
    """Formatiert Trainingsbeispiele im Mistral-Instruct-Chat-Format."""
    formatted = []
    system_prompt = (
        "Du bist die Support-KI eines Discord-Roleplay-Servers. Du erfindest niemals "
        "Informationen, eskalierst bei Unsicherheit an das Team und triffst keine finalen "
        "Entscheidungen über Sanktionen oder Bewerbungen."
    )
    for ex in examples:
        formatted.append(
            {
                "messages": [
                    {"role": "system", "content": system_prompt},
                    {"role": "user", "content": ex["instruction"]},
                    {"role": "assistant", "content": ex["output"]},
                ]
            }
        )
    return formatted


def run_qlora_finetune(dataset, base_model: str, run_id: str, hyperparams: dict) -> str:
    """
    Führt das eigentliche QLoRA-Training aus.

    Hinweis: Der konkrete transformers/peft-Trainingscode hängt stark von der lokal
    verfügbaren Hardware/Bibliotheksversion ab. Hier als klar kommentiertes Gerüst, das im
    Zielsystem mit den tatsächlich installierten Paketen ausgefüllt wird:

        from transformers import AutoModelForCausalLM, AutoTokenizer, BitsAndBytesConfig, TrainingArguments
        from peft import LoraConfig, get_peft_model, prepare_model_for_kbit_training
        from trl import SFTTrainer

        bnb_config = BitsAndBytesConfig(
            load_in_4bit=True,
            bnb_4bit_quant_type="nf4",
            bnb_4bit_compute_dtype="bfloat16",
        )
        model = AutoModelForCausalLM.from_pretrained(base_model, quantization_config=bnb_config, device_map="auto")
        tokenizer = AutoTokenizer.from_pretrained(base_model)
        model = prepare_model_for_kbit_training(model)

        lora_config = LoraConfig(
            r=hyperparams.get("lora_r", 16),
            lora_alpha=hyperparams.get("lora_alpha", 32),
            lora_dropout=hyperparams.get("lora_dropout", 0.05),
            target_modules=["q_proj", "k_proj", "v_proj", "o_proj"],
            task_type="CAUSAL_LM",
        )
        model = get_peft_model(model, lora_config)

        trainer = SFTTrainer(
            model=model,
            tokenizer=tokenizer,
            train_dataset=dataset,
            args=TrainingArguments(
                output_dir=f"./training/runs/{run_id}",
                num_train_epochs=hyperparams.get("epochs", 3),
                per_device_train_batch_size=hyperparams.get("batch_size", 2),
                gradient_accumulation_steps=hyperparams.get("grad_accum", 8),
                learning_rate=hyperparams.get("learning_rate", 2e-4),
                fp16=False,
                bf16=True,
                logging_steps=10,
                save_strategy="epoch",
            ),
        )
        trainer.train()
        trainer.model.save_pretrained(f"./training/runs/{run_id}/adapter")

    Danach: Adapter mergen (`model.merge_and_unload()`), als safetensors speichern,
    per llama.cpp `convert_hf_to_gguf.py` + `quantize` zu GGUF Q4_K_M/Q5_K_M konvertieren.
    """
    output_dir = Path(f"./training/runs/{run_id}")
    output_dir.mkdir(parents=True, exist_ok=True)

    # --- Platzhalter für den echten Trainingscode (siehe Docstring oben) ---
    # Dieses Gerüst schreibt die vorbereiteten Trainingsdaten und Hyperparameter weg,
    # damit der reale Trainingscode im Zielsystem direkt andocken kann.
    with open(output_dir / "prepared_dataset.jsonl", "w", encoding="utf-8") as f:
        for row in dataset:
            f.write(json.dumps(row, ensure_ascii=False) + "\n")
    with open(output_dir / "hyperparams.json", "w", encoding="utf-8") as f:
        json.dump(hyperparams, f, indent=2)

    gguf_path = output_dir / "model.gguf"
    return str(gguf_path)


def build_ollama_modelfile(gguf_path: str, run_id: str) -> str:
    """Erzeugt ein Ollama-Modelfile und registriert die neue Version als eigenständigen Tag."""
    tag = f"brp-support-ki:{run_id[:8]}"
    modelfile_path = Path(gguf_path).parent / "Modelfile"

    system_prompt = (
        "Du bist die Support-KI eines Discord-Roleplay-Servers. Du erfindest niemals "
        "Informationen und eskalierst bei Unsicherheit an das Team."
    )
    modelfile_content = f'FROM {gguf_path}\nSYSTEM """{system_prompt}"""\nPARAMETER temperature 0.3\n'
    modelfile_path.write_text(modelfile_content, encoding="utf-8")

    subprocess.run(["ollama", "create", tag, "-f", str(modelfile_path)], check=True)
    return tag


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--dataset", required=True)
    parser.add_argument("--base-model", required=True)
    parser.add_argument("--run-id", required=True)
    parser.add_argument("--hyperparams", required=True)
    args = parser.parse_args()

    hyperparams = json.loads(args.hyperparams)

    print(f"[INFO] Lade Datensatz {args.dataset}", file=sys.stderr)
    raw_examples = load_and_validate_dataset(args.dataset)
    formatted = format_as_chat_template(raw_examples)

    print(f"[INFO] {len(formatted)} valide Beispiele, starte Fine-Tuning auf {args.base_model}", file=sys.stderr)
    gguf_path = run_qlora_finetune(formatted, args.base_model, args.run_id, hyperparams)

    print("[INFO] Baue Ollama-Modelfile und registriere Modell", file=sys.stderr)
    tag = build_ollama_modelfile(gguf_path, args.run_id)

    print(f"[INFO] Fertig. Modell-Tag: {tag}", file=sys.stderr)
    # Vertrag mit TrainingRunner.ts: letzte stdout-Zeile = Modell-Tag
    print(tag)


if __name__ == "__main__":
    main()
