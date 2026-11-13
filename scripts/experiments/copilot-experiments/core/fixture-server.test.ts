import { afterEach, describe, expect, it } from "vitest";
import { startFixtureServer } from "./fixture-server.js";

describe("startFixtureServer", () => {
  let server: Awaited<ReturnType<typeof startFixtureServer>> | undefined;

  afterEach(async () => {
    await server?.close();
    server = undefined;
  });

  it("GET /ok responde 200 com {ok:true}", async () => {
    server = await startFixtureServer(0);
    const res = await fetch(`http://127.0.0.1:${server.port}/ok`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
  });

  it("GET /slow?ms=300 leva pelo menos 300 ms", async () => {
    server = await startFixtureServer(0);
    const start = performance.now();
    const res = await fetch(`http://127.0.0.1:${server.port}/slow?ms=300`);
    const elapsed = performance.now() - start;
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, ms: 300 });
    expect(elapsed).toBeGreaterThanOrEqual(295);
  });

  it("GET /slow?ms=9000 responde 400", async () => {
    server = await startFixtureServer(0);
    const res = await fetch(`http://127.0.0.1:${server.port}/slow?ms=9000`);
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "ms inválido" });
  });

  it("rejeita ms ausente, negativo ou não inteiro", async () => {
    server = await startFixtureServer(0);
    for (const query of ["", "?ms=-1", "?ms=abc", "?ms=1.5"]) {
      const res = await fetch(`http://127.0.0.1:${server.port}/slow${query}`);
      expect(res.status, query).toBe(400);
    }
  });

  it("rota desconhecida responde 404", async () => {
    server = await startFixtureServer(0);
    const res = await fetch(`http://127.0.0.1:${server.port}/nada`);
    expect(res.status).toBe(404);
  });
});
