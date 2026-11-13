import { describe, expect, it, vi } from "vitest";
import { collectDiagnosis, waitForTrace } from "./collect.js";

const TRACE_ID = "0af7651916cd43dd8448eb211c80319c";

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function detail(events: number, raspEvents = 0, alerts = 0) {
  return {
    traceId: TRACE_ID,
    events: Array.from({ length: events }, (_, i) => ({ id: String(i) })),
    raspEvents: Array.from({ length: raspEvents }, (_, i) => ({ id: String(i) })),
    alerts: Array.from({ length: alerts }, (_, i) => ({ id: String(i) })),
    spanCount: events,
    durationMs: null,
  };
}

const insight = {
  traceId: TRACE_ID,
  verdict: "attack_blocked",
  severity: "critical",
  headline: "h",
  narrative: "n",
  rootCause: { category: "rasp", summary: "s", service: "demo-api", spanId: null },
  causalChain: [],
  recommendations: [],
  correlatedPillars: ["rasp"],
  source: "causal-engine",
  generatedAt: "2026-11-12T00:00:00.000Z",
};

describe("waitForTrace", () => {
  it("devolve o trace quando a contagem é atingida na terceira leitura", async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(json(detail(0)))
      .mockResolvedValueOnce(json(detail(1)))
      .mockResolvedValueOnce(json(detail(2)));

    const result = await waitForTrace(
      TRACE_ID,
      { events: 2 },
      {
        baseUrl: "http://127.0.0.1:3101/",
        apiKey: "k",
        fetchImpl: fetchImpl as unknown as typeof fetch,
        intervalMs: 1,
      },
    );

    expect(fetchImpl).toHaveBeenCalledTimes(3);
    expect(result.events).toHaveLength(2);
    const [url, init] = fetchImpl.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(`http://127.0.0.1:3101/api/v1/traces/${TRACE_ID}`);
    expect((init.headers as Record<string, string>)["x-api-key"]).toBe("k");
  });

  it("falha por timeout com 'trace <id> incompleto: events 1/2'", async () => {
    const fetchImpl = vi.fn(async () => json(detail(1)));

    await expect(
      waitForTrace(
        TRACE_ID,
        { events: 2 },
        {
          baseUrl: "http://x",
          fetchImpl: fetchImpl as unknown as typeof fetch,
          timeoutMs: 40,
          intervalMs: 5,
        },
      ),
    ).rejects.toThrow(`trace ${TRACE_ID} incompleto: events 1/2`);
    expect(fetchImpl.mock.calls.length).toBeGreaterThan(1);
  });

  it("404 contínuo também gera timeout, e não sucesso", async () => {
    const fetchImpl = vi.fn(async () => json({ error: "Trace não encontrado" }, 404));

    await expect(
      waitForTrace(
        TRACE_ID,
        { events: 1 },
        {
          baseUrl: "http://x",
          fetchImpl: fetchImpl as unknown as typeof fetch,
          timeoutMs: 40,
          intervalMs: 5,
        },
      ),
    ).rejects.toThrow(new RegExp(`trace ${TRACE_ID} incompleto: events 0/1`));
  });

  it("404 contínuo falha mesmo sem contagens esperadas", async () => {
    const fetchImpl = vi.fn(async () => json({ error: "x" }, 404));

    await expect(
      waitForTrace(
        TRACE_ID,
        {},
        {
          baseUrl: "http://x",
          fetchImpl: fetchImpl as unknown as typeof fetch,
          timeoutMs: 20,
          intervalMs: 5,
        },
      ),
    ).rejects.toThrow(/incompleto/);
  });

  it("exige todas as contagens (events, raspEvents e alerts)", async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(json(detail(2, 0, 0)))
      .mockResolvedValueOnce(json(detail(2, 1, 0)))
      .mockResolvedValueOnce(json(detail(2, 1, 1)));

    const result = await waitForTrace(
      TRACE_ID,
      { events: 2, raspEvents: 1, alerts: 1 },
      { baseUrl: "http://x", fetchImpl: fetchImpl as unknown as typeof fetch, intervalMs: 1 },
    );

    expect(fetchImpl).toHaveBeenCalledTimes(3);
    expect(result.alerts).toHaveLength(1);
  });

  it("tolera falha de rede transitória", async () => {
    const fetchImpl = vi
      .fn()
      .mockRejectedValueOnce(new Error("ECONNRESET"))
      .mockResolvedValueOnce(json(detail(1)));

    const result = await waitForTrace(
      TRACE_ID,
      { events: 1 },
      { baseUrl: "http://x", fetchImpl: fetchImpl as unknown as typeof fetch, intervalMs: 1 },
    );

    expect(result.events).toHaveLength(1);
  });
});

describe("collectDiagnosis", () => {
  function routedFetch(handlers: {
    insight: () => Response;
    mcpCall: () => Response;
  }) {
    const calls: Array<{ url: string; init?: RequestInit; body?: Record<string, unknown> }> = [];
    const fn = vi.fn(async (url: string, init?: RequestInit) => {
      const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : undefined;
      calls.push({ url, init, body });
      if (url.endsWith("/insight")) return handlers.insight();
      if (body?.method === "initialize") {
        return json({
          jsonrpc: "2.0",
          id: 1,
          result: { protocolVersion: "2025-06-18", capabilities: { tools: {} } },
        });
      }
      if (body && body.id === undefined) return new Response(null, { status: 202 });
      return handlers.mcpCall();
    });
    return { fn: fn as unknown as typeof fetch, calls };
  }

  it("lê o insight por HTTP e por MCP (initialize e depois tools/call)", async () => {
    const { fn, calls } = routedFetch({
      insight: () => json(insight),
      mcpCall: () =>
        json({
          jsonrpc: "2.0",
          id: 2,
          result: {
            content: [{ type: "text", text: JSON.stringify({ trace: detail(1), insight }, null, 2) }],
          },
        }),
    });

    const result = await collectDiagnosis(TRACE_ID, {
      baseUrl: "http://127.0.0.1:3101",
      apiKey: "k",
      fetchImpl: fn,
    });

    expect(result.http).toEqual(insight);
    expect(result.mcp).toEqual(insight);

    const rpcCalls = calls.filter((c) => c.url.endsWith("/api/v1/mcp"));
    expect(rpcCalls.map((c) => c.body?.method)).toEqual([
      "initialize",
      "notifications/initialized",
      "tools/call",
    ]);
    const toolCall = rpcCalls[2];
    expect(toolCall.body).toMatchObject({
      jsonrpc: "2.0",
      params: { name: "investigate_trace", arguments: { traceId: TRACE_ID } },
    });
    const headers = toolCall.init?.headers as Record<string, string>;
    expect(headers["MCP-Protocol-Version"]).toBe("2025-06-18");
    expect(headers["x-api-key"]).toBe("k");
  });

  it("404 no HTTP vira { status: 404 } e isError no MCP vira { isError: true }", async () => {
    const { fn } = routedFetch({
      insight: () => json({ error: "Trace não encontrado" }, 404),
      mcpCall: () =>
        json({
          jsonrpc: "2.0",
          id: 2,
          result: { isError: true, content: [{ type: "text", text: `Trace não encontrado: ${TRACE_ID}` }] },
        }),
    });

    const result = await collectDiagnosis(TRACE_ID, { baseUrl: "http://x", fetchImpl: fn });

    expect(result.http).toEqual({ status: 404 });
    expect(result.mcp).toEqual({ isError: true });
  });

  it("erro JSON-RPC no MCP vira { isError: true }", async () => {
    const { fn } = routedFetch({
      insight: () => json(insight),
      mcpCall: () => json({ jsonrpc: "2.0", id: 2, error: { code: -32602, message: "x" } }),
    });

    const result = await collectDiagnosis(TRACE_ID, { baseUrl: "http://x", fetchImpl: fn });

    expect(result.mcp).toEqual({ isError: true });
  });
});
