import "dotenv/config";
import type { SyncConfig } from "./types";

// ─── Required env vars ────────────────────────────────────────────────────────

const REQUIRED = [
  "LINEAR_API_KEY",
  "GOOGLE_CLIENT_ID",
  "GOOGLE_CLIENT_SECRET",
  "GOOGLE_REFRESH_TOKEN",
] as const;

function validateEnv(): void {
  const missing = REQUIRED.filter((k) => !process.env[k]);
  if (missing.length > 0) {
    console.error("❌ Missing required environment variables:");
    for (const k of missing) console.error(`   • ${k}`);
    console.error("\nCopy .env.example → .env and fill in the values.");
    process.exit(1);
  }
}

// ─── Config loader ────────────────────────────────────────────────────────────

export function loadConfig(): SyncConfig {
  validateEnv();

  return {
    linearApiKey: process.env.LINEAR_API_KEY!,
    googleClientId: process.env.GOOGLE_CLIENT_ID!,
    googleClientSecret: process.env.GOOGLE_CLIENT_SECRET!,
    googleRefreshToken: process.env.GOOGLE_REFRESH_TOKEN!,
    lookBackDays: parseInt(process.env.LOOK_BACK_DAYS ?? "7", 10),
    dryRun: process.env.SYNC_DRY_RUN === "true",
    debug: process.env.SYNC_DEBUG === "1" || process.env.SYNC_DEBUG === "true",
    logFormat:
      process.env.SYNC_LOG_FORMAT === "json"
        ? "json"
        : "text",
  };
}
