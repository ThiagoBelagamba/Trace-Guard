import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import type { TraceDetail } from "@traceguard/shared";
import { synthesizeTraceInsight } from "../../../../apps/backend/src/traces/insight.js";
import { parseLlmRefinement } from "../../../../apps/backend/src/traces/llm-guard.js";
import { startCountingProxy } from "./counting-proxy.js";

const detail: TraceDetail = {
  traceId: "55555555555555555555555555555555",
  spanCount: 1,
  durationMs: 3,
  events: [],
  raspEvents: [
    {
      traceId: "55555555555555555555555555555555",
      spanId: "eeee1111eeee1111",
      service: "demo-api",
      threatType: "bot_user_agent",
      action: "blocked",
      clientIp: "192.0.2.10",
      userAgent: "curl/8.0",
      path: "/api/orders",
      method: "GET",
      score: 70,
      metadata: { threats: ["bot_user_agent", "missing_headers"] },
      timestamp: "2026-11-09T10:00:00.000Z",
    },
  ],
  alerts: [],
};

describe("startCountingProxy", () => {
  const closers: Array<() => Promise<void>> = [];

  afterEach(async () => {
    for (const close of closers.splice(0)) await close();
  });

  async function post(port: number, path = "/chat/completions", body = "{}") {
    return fetch(`http://127.0.0.1:${port}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body,
    });
  }

  it("conta 3 requisições e reset() zera", async () => {
    const proxy = await startCountingProxy({ port: 0, target: "stub" });
    closers.push(proxy.close);

    for (let i = 0; i < 3; i++) await post(proxy.port);
    expect(proxy.count()).toBe(3);

    proxy.reset();
    expect(proxy.count()).toBe(0);
  });

  it("não conta rotas que não terminam em /chat/completions", async () => {
    const proxy = await startCountingProxy({ port: 0, target: "stub" });
    closers.push(proxy.close);

    await post(proxy.port, "/v1/models");
    await fetch(`http://127.0.0.1:${proxy.port}/chat/completions`);
    expect(proxy.count()).toBe(0);

    await post(proxy.port, "/v1/chat/completions");
    expect(proxy.count()).toBe(1);
  });

  it("modo stub devolve um corpo aceito por parseLlmRefinement", async () => {
    const proxy = await startCountingProxy({ port: 0, target: "stub" });
    closers.push(proxy.close);

    const res = await post(proxy.port);
    expect(res.status).toBe(200);
    const json = (await res.json()) as { choices: Array<{ message: { content: string } }> };
    const content = json.choices[0]!.message.content;
    expect(typeof content).toBe("string");

    const base = synthesizeTraceInsight(detail);
    expect(base.verdict).not.toBe("normal");
    const parsed = parseLlmRefinement(content, base);
    expect(parsed.ok).toBe(true);
  });

  it("com target URL repassa método, caminho, headers e corpo e devolve status e corpo", async () => {
    let seen: { method?: string; url?: string; auth?: string; body: string } = { body: "" };
    const upstream = http.createServer((req, res) => {
      const chunks: Buffer[] = [];
      req.on("data", (c: Buffer) => chunks.push(c));
      req.on("end", () => {
        seen = {
          method: req.method,
          url: req.url,
          auth: req.headers.authorization,
          body: Buffer.concat(chunks).toString("utf8"),
        };
        res.writeHead(201, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ from: "upstream" }));
      });
    });
    await new Promise<void>((resolve) => upstream.listen(0, "127.0.0.1", resolve));
    closers.push(
      () =>
        new Promise<void>((resolve) => {
          upstream.close(() => resolve());
          upstream.closeAllConnections();
        })
    );
    const upstreamPort = (upstream.address() as AddressInfo).port;

    const proxy = await startCountingProxy({ port: 0, target: `http://127.0.0.1:${upstreamPort}` });
    closers.push(proxy.close);

    const res = await fetch(`http://127.0.0.1:${proxy.port}/v1/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer abc" },
      body: '{"model":"m"}',
    });

    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ from: "upstream" });
    expect(seen).toEqual({
      method: "POST",
      url: "/v1/chat/completions",
      auth: "Bearer abc",
      body: '{"model":"m"}',
    });
    expect(proxy.count()).toBe(1);
  });
});
