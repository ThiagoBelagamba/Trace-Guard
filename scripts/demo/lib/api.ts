import type { TraceDetail } from "../../../packages/shared/src/index.ts";
import type { DemoEnv } from "./env.ts";

export class DemoError extends Error {
  readonly hint?: string;

  constructor(message: string, hint?: string) {
    super(message);
    this.name = "DemoError";
    this.hint = hint;
  }
}

export interface ApiClient {
  get<T>(path: string): Promise<T>;
  post<T>(path: string, body: unknown): Promise<T>;
  patch<T>(path: string, body: unknown): Promise<T>;
  del(path: string): Promise<void>;
  mcp<T>(method: string, params?: Record<string, unknown>): Promise<T>;
}

const API_KEY_HINT =
  "O backend exige chave: defina API_KEY no .env da raiz com o mesmo valor usado pelo backend.";

function backendDown(url: string): DemoError {
  return new DemoError(`Backend inacessível em ${url}`, "Suba o backend com: pnpm dev");
}

export function createApiClient(env: DemoEnv, fetchImpl: typeof fetch = fetch): ApiClient {
  let rpcId = 0;

  async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
    const url = `${env.apiUrl}${path}`;
    const headers: Record<string, string> = {};
    if (env.apiKey) headers["x-api-key"] = env.apiKey;
    if (body !== undefined) headers["Content-Type"] = "application/json";

    let response: Response;
    try {
      response = await fetchImpl(url, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch {
      throw backendDown(env.apiUrl);
    }

    if (response.status === 401) {
      throw new DemoError("Backend recusou a chave de acesso (HTTP 401)", API_KEY_HINT);
    }
    if (!response.ok) {
      const text = await response.text().catch(() => "");
      throw new DemoError(`${method} ${path} respondeu HTTP ${response.status}${text ? `: ${text.slice(0, 200)}` : ""}`);
    }
    if (response.status === 204) return undefined as T;
    const text = await response.text();
    return (text ? JSON.parse(text) : undefined) as T;
  }

  return {
    get: (path) => request("GET", path),
    post: (path, body) => request("POST", path, body),
    patch: (path, body) => request("PATCH", path, body),
    del: async (path) => {
      await request<void>("DELETE", path);
    },
    async mcp<T>(method: string, params?: Record<string, unknown>): Promise<T> {
      rpcId += 1;
      const payload: Record<string, unknown> = { jsonrpc: "2.0", id: rpcId, method };
      if (params !== undefined) payload.params = params;
      const response = await request<{ result?: T; error?: { code: number; message: string } }>(
        "POST",
        "/api/v1/mcp",
        payload
      );
      if (response?.error) {
        throw new DemoError(`MCP ${method}: ${response.error.message} (código ${response.error.code})`);
      }
      return response?.result as T;
    },
  };
}

export interface HealthCheck {
  name: string;
  url: string;
  hint: string;
}

/** Confere que cada serviço responde 2xx; falha na primeira indisponibilidade, com a dica dela. */
export async function preflight(checks: HealthCheck[], fetchImpl: typeof fetch = fetch): Promise<void> {
  for (const check of checks) {
    let ok = false;
    try {
      const response = await fetchImpl(check.url, { signal: AbortSignal.timeout(3000) });
      ok = response.ok;
    } catch {
      ok = false;
    }
    if (!ok) throw new DemoError(`${check.name} não está respondendo em ${check.url}`, check.hint);
  }
}

const realSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export async function waitFor<T>(
  probe: () => Promise<T | null | undefined>,
  opts: {
    timeoutMs: number;
    intervalMs?: number;
    what: string;
    hint?: string;
    sleep?: (ms: number) => Promise<void>;
    now?: () => number;
  }
): Promise<T> {
  const sleep = opts.sleep ?? realSleep;
  const now = opts.now ?? Date.now;
  const interval = opts.intervalMs ?? 1000;
  const deadline = now() + opts.timeoutMs;

  for (;;) {
    const value = await probe();
    if (value !== null && value !== undefined) return value;
    if (now() >= deadline) {
      throw new DemoError(
        `Tempo esgotado aguardando ${opts.what} (${Math.round(opts.timeoutMs / 1000)} s)`,
        opts.hint
      );
    }
    await sleep(interval);
  }
}

/** Espera o trace ser persistido (a ingestão passa pelo RabbitMQ). 404 significa "ainda não". */
export function waitForTrace(
  api: ApiClient,
  traceId: string,
  opts: { timeoutMs?: number; minEvents?: number; minRasp?: number } = {}
): Promise<TraceDetail> {
  const minEvents = opts.minEvents ?? 0;
  const minRasp = opts.minRasp ?? 0;
  return waitFor(
    async () => {
      try {
        const detail = await api.get<TraceDetail>(`/api/v1/traces/${traceId}`);
        if (detail.events.length >= minEvents && detail.raspEvents.length >= minRasp) return detail;
        return null;
      } catch (error) {
        if (error instanceof DemoError && error.message.includes("HTTP 404")) return null;
        throw error;
      }
    },
    {
      timeoutMs: opts.timeoutMs ?? 20_000,
      intervalMs: 500,
      what: `o trace ${traceId} ser persistido`,
      hint: "Confira se o backend está consumindo a fila do RabbitMQ (logs do pnpm dev).",
    }
  );
}
