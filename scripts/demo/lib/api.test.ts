import { describe, expect, it } from "vitest";
import { createApiClient, DemoError, preflight, waitFor } from "./api.ts";
import type { DemoEnv } from "./env.ts";

const env: DemoEnv = {
  apiUrl: "http://backend.test",
  demoApiUrl: "http://demo.test",
  apiKey: undefined,
  uptimeHost: "localhost",
};

interface Call {
  url: string;
  init?: RequestInit;
}

function fakeFetch(respond: (call: Call) => Response) {
  const calls: Call[] = [];
  const impl = (async (url: string | URL, init?: RequestInit) => {
    const call = { url: String(url), init };
    calls.push(call);
    return respond(call);
  }) as typeof fetch;
  return { calls, impl };
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("createApiClient", () => {
  it("converte HTTP 401 em DemoError com dica sobre API_KEY", async () => {
    const { impl } = fakeFetch(() => json({ error: "Não autorizado" }, 401));
    const api = createApiClient(env, impl);
    const err = await api.get("/api/v1/events").catch((e: unknown) => e);
    expect(err).toBeInstanceOf(DemoError);
    expect((err as DemoError).hint).toContain("API_KEY");
  });

  it("envia x-api-key quando a chave existe", async () => {
    const { calls, impl } = fakeFetch(() => json({ ok: true }));
    const api = createApiClient({ ...env, apiKey: "k" }, impl);
    await api.get("/api/v1/events");
    const headers = new Headers(calls[0]!.init?.headers);
    expect(headers.get("x-api-key")).toBe("k");
    expect(calls[0]!.url).toBe("http://backend.test/api/v1/events");
  });

  it("faz chamadas JSON-RPC 2.0 ao MCP e devolve result", async () => {
    const { calls, impl } = fakeFetch(() =>
      json({ jsonrpc: "2.0", id: 1, result: { tools: [] } })
    );
    const api = createApiClient(env, impl);
    const result = await api.mcp<{ tools: unknown[] }>("tools/list");
    expect(result).toEqual({ tools: [] });
    expect(calls[0]!.url).toBe("http://backend.test/api/v1/mcp");
    expect(JSON.parse(String(calls[0]!.init?.body))).toEqual({
      jsonrpc: "2.0",
      id: 1,
      method: "tools/list",
    });
  });

  it("rejeita resposta MCP com erro JSON-RPC", async () => {
    const { impl } = fakeFetch(() =>
      json({ jsonrpc: "2.0", id: 1, error: { code: -32601, message: "Método não suportado" } })
    );
    const api = createApiClient(env, impl);
    const err = await api.mcp("x/y").catch((e: unknown) => e);
    expect(err).toBeInstanceOf(DemoError);
    expect((err as Error).message).toContain("Método não suportado");
  });
});

describe("preflight", () => {
  it("falha com a dica do serviço fora do ar", async () => {
    const impl = (async () => {
      throw new TypeError("fetch failed");
    }) as typeof fetch;
    const err = await preflight(
      [{ name: "backend", url: "http://backend.test/health", hint: "rode pnpm dev" }],
      impl
    ).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(DemoError);
    expect((err as DemoError).hint).toBe("rode pnpm dev");
    expect((err as Error).message).toContain("backend");
  });

  it("passa quando todos respondem 200", async () => {
    const { impl } = fakeFetch(() => json({ status: "ok" }));
    await expect(
      preflight([{ name: "backend", url: "http://backend.test/health", hint: "" }], impl)
    ).resolves.toBeUndefined();
  });
});

describe("waitFor", () => {
  it("esgota o tempo com mensagem e dica", async () => {
    let t = 0;
    const err = await waitFor(async () => null, {
      timeoutMs: 1000,
      intervalMs: 200,
      what: "a checagem up",
      hint: "use DEMO_UPTIME_HOST",
      now: () => t,
      sleep: async (ms) => {
        t += ms;
      },
    }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(DemoError);
    expect((err as Error).message).toContain("a checagem up");
    expect((err as DemoError).hint).toBe("use DEMO_UPTIME_HOST");
  });

  it("devolve o primeiro valor não nulo", async () => {
    let calls = 0;
    const value = await waitFor(async () => (++calls >= 3 ? "pronto" : null), {
      timeoutMs: 10_000,
      what: "x",
      sleep: async () => {},
    });
    expect(value).toBe("pronto");
    expect(calls).toBe(3);
  });
});
