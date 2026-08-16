import "dotenv/config";
import { z } from "zod";

const EnvSchema = z.object({
  DISCORD_TOKEN: z.string().min(1),
  DISCORD_CLIENT_ID: z.string().min(1),
  DISCORD_GUILD_ID: z.string().min(1),
  DATABASE_URL: z.string().min(1),

  OLLAMA_BASE_URL: z.string().default("http://localhost:11434"),
  OLLAMA_MODEL: z.string().default("brp-support-ki:latest"),
  OLLAMA_EMBEDDING_MODEL: z.string().default("nomic-embed-text"),

  TRAINING_RUNNER_SCRIPT_PATH: z.string().default("./training/scripts/run_finetune.py"),
  TRAINING_DATA_EXPORT_DIR: z.string().default("./training/data"),
  TRAINING_EVAL_DIR: z.string().default("./training/eval"),

  TICKET_RETENTION_DAYS: z.coerce.number().default(90),
  TRAINING_DATA_RETENTION_DAYS: z.coerce.number().default(365),

  LOG_LEVEL: z.string().default("info"),
});

export type Env = z.infer<typeof EnvSchema>;

function loadEnv(): Env {
  const parsed = EnvSchema.safeParse(process.env);
  if (!parsed.success) {
    // eslint-disable-next-line no-console
    console.error("Ungültige Umgebungsvariablen:", parsed.error.flatten().fieldErrors);
    process.exit(1);
  }
  return parsed.data;
}

export const env = loadEnv();
