/**
 * Coleta de trace e diagnóstico (plano 2026-11-12-experiment-5-copilot, Task B3).
 * Os eventos APM passam pelo RabbitMQ e o SDK exporta em lote; ler cedo demais devolve
 * um trace incompleto. `waitForTrace` só retorna quando as contagens esperadas chegam.
 */
import type { TraceDetail, TraceInsight } from "../../../../packages/shared/src/index.ts";

export interface CollectOptions {
  baseUrl: string;
  apiKey?: string;
  fetchImpl?: typeof fetch;
}

export interface WaitForTraceOptions extends CollectOptions {
  timeoutMs?: number;
  intervalMs?: number;
}

export interface TraceExpectation {
  events?: number;
  raspEvents?: number;
  alerts?: number;
}

export type HttpDiagnosis = TraceInsight | { status: number };
export type McpDiagnosis = TraceInsight | { isError: true };

const MCP_PROTOCOL_VERSION = "2025-06-18";

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function baseOf(url: string): string {
  return url.replace(/\/+$/, "");
}

function authHeaders(apiKey: string | undefined): Record<string, string> {
  return apiKey ? { "x-api-key": apiKey } : {};
}

function observedCounts(detail: TraceDetail): Required<TraceExpectation> {
  return {
    events: detail.events?.length ?? 0,
    raspEvents: detail.raspEvents?.length ?? 0,
    alerts: detail.alerts?.length ?? 0,
  };
}

const EXPECT_KEYS = ["events", "raspEvents", "alerts"] as const;

/** Chaves esperadas cuja contagem observada ainda não foi atingida. */
function unmet(
  expected: TraceExpectation,
  seen: Required<TraceExpectation>,
): Array<(typeof EXPECT_KEYS)[number]> {
  return EXPECT_KEYS.filter((key) => {
    const want = expected[key];
    return want !== undefined && seen[key] < want;
  });
}

/**
 * Lê `GET /api/v1/traces/:traceId` a cada `intervalMs` (padrão 250 ms) até que as contagens
 * esperadas sejam atingidas (>=). 404 e erros de rede contam como "ainda não": nunca viram sucesso.
 */
export async function waitForTrace(
  traceId: string,
  expected: TraceExpectation,
  opts: WaitForTraceOptions,
): Promise<TraceDetail> {
  const fetchImpl = opts.fetchImpl ?? fetch;
  const timeoutMs = opts.timeoutMs ?? 15_000;
  const intervalMs = opts.intervalMs ?? 250;
  const url = `${baseOf(opts.baseUrl)}/api/v1/traces/${encodeURIComponent(traceId)}`;
  const deadline = Date.now() + timeoutMs;

  let seen: Required<TraceExpectation> = { events: 0, raspEvents: 0, alerts: 0 };
  let note = "";

  for (;;) {
    try {
      const res = await fetchImpl(url, { headers: authHeaders(opts.apiKey) });
      if (res.status === 200) {
        const detail = (await res.json()) as TraceDetail;
        seen = observedCounts(detail);
        note = "";
        if (unmet(expected, seen).length === 0) return detail;
      } else {
        seen = { events: 0, raspEvents: 0, alerts: 0 };
        note = res.status === 404 ? "não encontrado (404)" : `HTTP ${res.status}`;
      }
    } catch (err) {
      note = `falha de rede: ${err instanceof Error ? err.message : String(err)}`;
    }

    if (Date.now() >= deadline) break;
    await delay(Math.min(intervalMs, Math.max(deadline - Date.now(), 1)));
  }

  const parts = EXPECT_KEYS.filter((key) => expected[key] !== undefined).map(
    (key) => `${key} ${seen[key]}/${expected[key]}`,
  );
  const detail = [parts.join(", "), note].filter((part) => part.length > 0).join(" — ");
  throw new Error(`trace ${traceId} incompleto: ${detail || "sem dados"}`);
}

async function fetchHttpDiagnosis(traceId: string, opts: CollectOptions): Promise<HttpDiagnosis> {
  const fetchImpl = opts.fetchImpl ?? fetch;
  const res = await fetchImpl(
    `${baseOf(opts.baseUrl)}/api/v1/traces/${encodeURIComponent(traceId)}/insight`,
    { headers: authHeaders(opts.apiKey) },
  );
  if (res.status !== 200) return { status: res.status };
  return (await res.json()) as TraceInsight;
}

async function rpc(
  opts: CollectOptions,
  body: Record<string, unknown>,
  protocolVersion?: string,
): Promise<Response> {
  const fetchImpl = opts.fetchImpl ?? fetch;
  return fetchImpl(`${baseOf(opts.baseUrl)}/api/v1/mcp`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
      ...(protocolVersion ? { "MCP-Protocol-Version": protocolVersion } : {}),
      ...authHeaders(opts.apiKey),
    },
    body: JSON.stringify(body),
  });
}

/** initialize → notifications/initialized → tools/call investigate_trace (JSON-RPC 2.0). */
async function fetchMcpDiagnosis(traceId: string, opts: CollectOptions): Promise<McpDiagnosis> {
  const init = await rpc(opts, {
    jsonrpc: "2.0",
    id: 1,
    method: "initialize",
    params: {
      protocolVersion: MCP_PROTOCOL_VERSION,
      capabilities: {},
      clientInfo: { name: "copilot-experiments", version: "1.0.0" },
    },
  });
  if (init.status !== 200) return { isError: true };
  const initBody = (await init.json()) as { result?: { protocolVersion?: string } };
  const negotiated = initBody.result?.protocolVersion ?? MCP_PROTOCOL_VERSION;

  // Notificação (sem id): o servidor responde 202 sem corpo.
  await rpc(opts, { jsonrpc: "2.0", method: "notifications/initialized" }, negotiated);

  const call = await rpc(
    opts,
    {
      jsonrpc: "2.0",
      id: 2,
      method: "tools/call",
      params: { name: "investigate_trace", arguments: { traceId } },
    },
    negotiated,
  );
  if (call.status !== 200) return { isError: true };

  const callBody = (await call.json()) as {
    error?: unknown;
    result?: { isError?: boolean; content?: Array<{ type?: string; text?: string }> };
  };
  if (callBody.error || callBody.result?.isError) return { isError: true };

  const text = callBody.result?.content?.find((item) => item.type === "text")?.text;
  if (typeof text !== "string") return { isError: true };
  try {
    const payload = JSON.parse(text) as { insight?: TraceInsight };
    return payload.insight ?? { isError: true };
  } catch {
    return { isError: true };
  }
}

/**
 * Diagnóstico do mesmo trace pelas duas superfícies: HTTP (`/insight`) e MCP (`investigate_trace`).
 * 404 no HTTP vira `{ status: 404 }`; erro ou trace inexistente no MCP vira `{ isError: true }`.
 */
export async function collectDiagnosis(
  traceId: string,
  opts: CollectOptions,
): Promise<{ http: HttpDiagnosis; mcp: McpDiagnosis }> {
  const http = await fetchHttpDiagnosis(traceId, opts);
  const mcp = await fetchMcpDiagnosis(traceId, opts);
  return { http, mcp };
}
