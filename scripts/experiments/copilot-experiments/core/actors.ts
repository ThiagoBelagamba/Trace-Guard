/**
 * Atores do D5-S (plano 2026-11-12-experiment-5-copilot, B.3.3 e Task B3).
 *
 * - Cliente instrumentado: processo filho com o SDK (`init()` é global, por isso um processo por trace).
 *   Este mesmo arquivo é o script do filho: `tsx core/actors.ts --trace '<json>'`.
 * - Atacante: requisição sem SDK, com `traceparent` e `X-Forwarded-For` controlados pelo harness.
 * - Ingestão direta: `POST /api/v1/ingest` para o que o SDK não cobre (evento `warn`).
 */
import { execFile } from "node:child_process";
import { randomBytes } from "node:crypto";
import http from "node:http";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import type { LogEvent } from "../../../../packages/shared/src/index.ts";

// ---------------------------------------------------------------------------
// Cabeçalhos fixos de cada perfil de cliente
// ---------------------------------------------------------------------------

export const BROWSER_USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
export const BOT_USER_AGENT = "python-requests/2.32.3";
const BROWSER_ACCEPT = "text/html,application/json";
const BROWSER_ACCEPT_LANGUAGE = "pt-BR,pt;q=0.9";

/** Navegador completo: UA de Chrome + Accept + Accept-Language. */
export function fullBrowserHeaders(): Record<string, string> {
  return {
    "User-Agent": BROWSER_USER_AGENT,
    Accept: BROWSER_ACCEPT,
    "Accept-Language": BROWSER_ACCEPT_LANGUAGE,
  };
}

/** Navegador sem idioma: UA de Chrome + Accept, sem Accept-Language. */
export function browserWithoutLanguageHeaders(): Record<string, string> {
  return { "User-Agent": BROWSER_USER_AGENT, Accept: BROWSER_ACCEPT };
}

/** Bot: UA python-requests, `Accept` com qualquer tipo (asterisco/asterisco), sem Accept-Language. */
export function botHeaders(): Record<string, string> {
  return { "User-Agent": BOT_USER_AGENT, Accept: "*/*" };
}

/** Bot que, fora o UA, manda cabeçalhos de navegador completo (S05). */
export function botWithBrowserHeaders(): Record<string, string> {
  return {
    "User-Agent": BOT_USER_AGENT,
    Accept: BROWSER_ACCEPT,
    "Accept-Language": BROWSER_ACCEPT_LANGUAGE,
  };
}

// ---------------------------------------------------------------------------
// Identificadores W3C
// ---------------------------------------------------------------------------

function nonZeroHex(bytes: number): string {
  for (;;) {
    const hex = randomBytes(bytes).toString("hex");
    if (/[1-9a-f]/.test(hex)) return hex;
  }
}

/** 32 hex aleatórios, nunca todos zero (W3C Trace Context). */
export function newTraceId(): string {
  return nonZeroHex(16);
}

/** 16 hex aleatórios, nunca todos zero. */
export function newSpanId(): string {
  return nonZeroHex(8);
}

export function newTraceparent(traceId: string): string {
  return `00-${traceId}-${newSpanId()}-01`;
}

// ---------------------------------------------------------------------------
// Atacante e ingestão direta
// ---------------------------------------------------------------------------

/**
 * Requisição sem SDK contra a demo-api. Usa `node:http` em vez de `fetch` porque o `fetch`
 * (undici) injeta `Accept-Language: *` e mascararia o cenário "sem idioma".
 * Devolve o status HTTP.
 */
export function attackRequest(opts: {
  baseUrl: string;
  path: string;
  ip: string;
  headers: Record<string, string>;
  traceId: string;
}): Promise<number> {
  const url = new URL(opts.path, opts.baseUrl);
  return new Promise<number>((resolve, reject) => {
    const req = http.request(
      url,
      {
        method: "GET",
        agent: false,
        headers: {
          ...opts.headers,
          "X-Forwarded-For": opts.ip,
          traceparent: newTraceparent(opts.traceId),
        },
      },
      (res) => {
        res.resume();
        res.on("end", () => resolve(res.statusCode ?? 0));
        res.on("error", reject);
      },
    );
    req.setTimeout(15_000, () => req.destroy(new Error(`timeout em ${url.href}`)));
    req.on("error", reject);
    req.end();
  });
}

const DEFAULT_INGEST_URL = "http://127.0.0.1:3101/api/v1/ingest";

/** `POST /api/v1/ingest` com um lote de um evento. Exige 2xx (o backend responde 202). */
export async function ingestDirect(
  event: LogEvent,
  apiKey: string,
  ingestUrl: string = DEFAULT_INGEST_URL,
): Promise<void> {
  const res = await fetch(ingestUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(apiKey ? { "x-api-key": apiKey } : {}),
    },
    body: JSON.stringify([event]),
  });
  if (!res.ok) {
    throw new Error(`ingestão direta falhou: HTTP ${res.status} ${await res.text()}`);
  }
}

// ---------------------------------------------------------------------------
// Cliente instrumentado (processo pai)
// ---------------------------------------------------------------------------

export interface TraceScriptInput {
  endpoint: string;
  apiKey: string;
  service: string;
  calls: Array<{ url: string }>;
}

function parseTraceId(stdout: string): string | null {
  const lines = stdout.split(/\r?\n/).reverse();
  for (const line of lines) {
    const text = line.trim();
    if (!text.startsWith("{")) continue;
    try {
      const parsed = JSON.parse(text) as { traceId?: unknown };
      if (typeof parsed.traceId === "string" && parsed.traceId.length > 0) return parsed.traceId;
    } catch {
      // o SDK também escreve linhas de log em stdout; segue procurando o JSON
    }
  }
  return null;
}

/**
 * Abre um trace num processo filho com o SDK, faz `calls` em sequência e devolve o `traceId`.
 * O filho chama `shutdown()` antes de sair, o que força a exportação do lote.
 */
export function instrumentedTrace(
  calls: Array<{ url: string }>,
  opts: { endpoint: string; apiKey: string; service?: string },
): Promise<string> {
  const input: TraceScriptInput = {
    endpoint: opts.endpoint,
    apiKey: opts.apiKey,
    service: opts.service ?? "copilot-client",
    calls,
  };
  const tsxCli = createRequire(import.meta.url).resolve("tsx/cli");
  const actorsPath = fileURLToPath(import.meta.url);

  return new Promise<string>((resolve, reject) => {
    execFile(
      process.execPath,
      [tsxCli, actorsPath, "--trace", JSON.stringify(input)],
      { timeout: 60_000, maxBuffer: 4 * 1024 * 1024, windowsHide: true },
      (error, stdout, stderr) => {
        // A linha com o traceId só é escrita depois de sdk.shutdown(), que já exportou a
        // telemetria. Se o processo cair depois disso (assertion do libuv ao encerrar no
        // Windows), o resultado continua válido.
        const traceId = parseTraceId(String(stdout));
        if (error && !traceId) {
          reject(
            new Error(`cliente instrumentado falhou: ${error.message}\n${String(stderr).trim()}`),
          );
          return;
        }
        if (!traceId) {
          reject(
            new Error(
              `cliente instrumentado não devolveu traceId. stdout: ${String(stdout).trim()}\n${String(stderr).trim()}`,
            ),
          );
          return;
        }
        resolve(traceId);
      },
    );
  });
}

// ---------------------------------------------------------------------------
// Cliente instrumentado (script do processo filho)
// ---------------------------------------------------------------------------

/** GET com o `http.get` patchado pelo SDK; erros de rede viram evento `error` no SDK e são ignorados aqui. */
function getIgnoringErrors(url: string): Promise<void> {
  return new Promise<void>((resolve) => {
    // `http.get` é lido na hora da chamada: o SDK o substitui em `init()`.
    const req = http.get(url, (res) => {
      res.resume();
      res.on("end", () => resolve());
      res.on("error", () => resolve());
    });
    req.setTimeout(10_000, () => req.destroy(new Error("timeout")));
    req.on("error", () => resolve());
  });
}

async function runTraceScript(raw: string): Promise<void> {
  const input = JSON.parse(raw) as TraceScriptInput;
  const sdk = await import("../../../../packages/sdk/src/index.ts");

  sdk.init({
    serviceName: input.service,
    endpoint: input.endpoint,
    apiKey: input.apiKey,
    flushIntervalMs: 200,
    // O cliente só produz eventos APM; o RASP não participa e não deve abrir conexões.
    rasp: { enabled: false },
  });

  let traceId = "";
  try {
    await sdk.withTraceAsync(async () => {
      traceId = sdk.getContext()?.traceId ?? "";
      for (const call of input.calls) {
        await getIgnoringErrors(call.url);
      }
    });
  } finally {
    await sdk.shutdown();
  }

  process.stdout.write(`${JSON.stringify({ traceId })}\n`);
  // Encerra naturalmente; o timer só age se algum handle do SDK ficar aberto.
  process.exitCode = 0;
  setTimeout(() => process.exit(0), 3000).unref();
}

const entry = process.argv[1] ?? "";
if (/actors\.[cm]?[tj]s$/.test(entry) && process.argv.includes("--trace")) {
  const raw = process.argv[process.argv.indexOf("--trace") + 1];
  runTraceScript(raw ?? "{}").catch((error) => {
    console.error("[actors] erro:", error);
    process.exit(1);
  });
}
