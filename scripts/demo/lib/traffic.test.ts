import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { newTraceCtx, profileHeaders, randomIp, rawRequest } from "./traffic.ts";

function hasHeader(headers: Record<string, string>, name: string): boolean {
  return Object.keys(headers).some((key) => key.toLowerCase() === name);
}

describe("newTraceCtx", () => {
  it("gera traceparent W3C com o traceId e o spanId", () => {
    const ctx = newTraceCtx();
    expect(ctx.traceparent).toMatch(/^00-[0-9a-f]{32}-[0-9a-f]{16}-01$/);
    expect(ctx.traceparent).toContain(ctx.traceId);
    expect(ctx.traceparent).toContain(ctx.spanId);
  });
});

describe("randomIp", () => {
  it("usa faixas de documentação", () => {
    for (let i = 0; i < 50; i++) {
      const match = /^(203\.0\.113|198\.51\.100)\.(\d+)$/.exec(randomIp());
      expect(match).not.toBeNull();
      const octet = Number(match![2]);
      expect(octet).toBeGreaterThanOrEqual(1);
      expect(octet).toBeLessThanOrEqual(254);
    }
  });
});

describe("profileHeaders", () => {
  it("só o navegador completo e o Googlebot enviam Accept-Language", () => {
    expect(hasHeader(profileHeaders("browser"), "accept-language")).toBe(true);
    expect(hasHeader(profileHeaders("googlebot"), "accept-language")).toBe(true);
    expect(hasHeader(profileHeaders("headless-chrome"), "accept-language")).toBe(false);
    expect(hasHeader(profileHeaders("python-requests"), "accept-language")).toBe(false);
  });

  it("identifica os User-Agents de cada perfil", () => {
    expect(profileHeaders("googlebot")["User-Agent"]).toContain("Googlebot");
    expect(profileHeaders("python-requests")["User-Agent"]).toContain("python-requests");
    expect(profileHeaders("headless-chrome")["User-Agent"]).toBe(
      profileHeaders("browser")["User-Agent"]
    );
  });
});

describe("rawRequest", () => {
  let server: http.Server | null = null;

  afterEach(async () => {
    await new Promise<void>((resolve) => (server ? server.close(() => resolve()) : resolve()));
    server = null;
  });

  it("envia exatamente os cabeçalhos pedidos, sem Accept-Language implícito", async () => {
    let received: http.IncomingHttpHeaders = {};
    server = http.createServer((req, res) => {
      received = req.headers;
      res.writeHead(201, { "Content-Type": "text/plain" });
      res.end("criado");
    });
    await new Promise<void>((resolve) => server!.listen(0, "127.0.0.1", resolve));
    const { port } = server.address() as AddressInfo;

    const response = await rawRequest(`http://127.0.0.1:${port}/api/products/1`, {
      headers: { ...profileHeaders("python-requests"), "X-Forwarded-For": "203.0.113.7" },
    });

    expect(response).toEqual({ status: 201, body: "criado" });
    expect(received["accept-language"]).toBeUndefined();
    expect(received["user-agent"]).toContain("python-requests");
    expect(received["x-forwarded-for"]).toBe("203.0.113.7");
  });
});
