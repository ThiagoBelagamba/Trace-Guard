import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export interface DemoEnv {
  apiUrl: string;
  demoApiUrl: string;
  apiKey?: string;
  uptimeHost: string;
}

/** Raiz do monorepo (scripts/demo/lib → ../../..). */
export const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");

function nonBlank(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
}

function stripSlash(url: string): string {
  return url.replace(/\/+$/, "");
}

export function readDemoEnv(source: Record<string, string | undefined>): DemoEnv {
  return {
    apiUrl: stripSlash(nonBlank(source.TRACEGUARD_API_URL) ?? "http://localhost:3001"),
    demoApiUrl: stripSlash(nonBlank(source.DEMO_API_URL) ?? "http://localhost:4000"),
    apiKey: nonBlank(source.API_KEY) ?? nonBlank(source.TRACEGUARD_API_KEY),
    uptimeHost: nonBlank(source.DEMO_UPTIME_HOST) ?? "localhost",
  };
}

/** Carrega o `.env` da raiz (o ambiente do processo tem precedência) e lê a configuração. */
export function loadDemoEnv(): DemoEnv {
  const file = resolve(REPO_ROOT, ".env");
  if (existsSync(file)) {
    const before = { ...process.env };
    try {
      process.loadEnvFile(file);
    } catch {
      // .env ilegível: segue só com o ambiente do processo
    }
    for (const [key, value] of Object.entries(before)) process.env[key] = value;
  }
  return readDemoEnv(process.env);
}
