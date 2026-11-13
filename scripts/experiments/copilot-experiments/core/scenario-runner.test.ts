import { describe, expect, it, vi } from "vitest";
import { runScenario, type RunContext, type ScenarioActors } from "./scenario-runner.js";
import type { ScenarioId, ScenarioParamsMap, ScenarioRun } from "./scenario-types.js";

const FIXTURE = "http://127.0.0.1:4200";
const CLOSED = "http://127.0.0.1:4299";
const DEMO_API = "http://127.0.0.1:4100";
const INGEST = "http://127.0.0.1:3101/api/v1/ingest";

type AttackOpts = Parameters<ScenarioActors["attackRequest"]>[0];
type TraceCall = { calls: Array<{ url: string }>; opts: { endpoint: string; apiKey: string; service?: string } };

function makeHarness() {
  const log: string[] = [];
  const attacks: AttackOpts[] = [];
  const traces: TraceCall[] = [];
  const ingested: Array<{ event: Parameters<ScenarioActors["ingestDirect"]>[0]; apiKey: string; url?: string }> = [];
  let counter = 0;

  const actors = {
    instrumentedTrace: vi.fn(async (calls: Array<{ url: string }>, opts: TraceCall["opts"]) => {
      traces.push({ calls, opts });
      log.push("trace");
      counter += 1;
      return `trace${String(counter).padStart(27, "0")}`;
    }),
    attackRequest: vi.fn(async (opts: AttackOpts) => {
      attacks.push(opts);
      log.push("attack");
      return 200;
    }),
    ingestDirect: vi.fn(async (event: Parameters<ScenarioActors["ingestDirect"]>[0], apiKey: string, url?: string) => {
      ingested.push({ event, apiKey, url });
      log.push("ingest");
    }),
  };

  const restartDemoApi = vi.fn(async (_env: Record<string, string>) => {
    log.push("restart");
  });
  const sleep = vi.fn(async (ms: number) => {
    log.push(`sleep:${ms}`);
  });

  const ctx: RunContext = {
    backendUrl: "http://127.0.0.1:3101",
    demoApiUrl: DEMO_API,
    fixtureUrl: FIXTURE,
    closedPortUrl: CLOSED,
    ingestUrl: INGEST,
    apiKey: "test-key",
    restartDemoApi,
    sleep,
  };

  return { actors: actors as unknown as ScenarioActors, rawActors: actors, ctx, log, attacks, traces, ingested, restartDemoApi, sleep };
}

function makeRun<K extends ScenarioId>(
  scenario: K,
  params: ScenarioParamsMap[K],
  extra: { requests?: number; evaluatedRequestIndex?: number } = {},
): ScenarioRun {
  return {
    id: `dev-${scenario}-01`,
    scenario,
    seed: "seed",
    params,
    requests: extra.requests ?? 1,
    evaluatedRequestIndex: extra.evaluatedRequestIndex,
  } as unknown as ScenarioRun;
}

const W3C_TRACE_ID = /^[0-9a-f]{32}$/;

describe("runScenario — ataques", () => {
  it("S01: 1 requisição de bot (python-requests, Accept */*, sem Accept-Language)", async () => {
    const h = makeHarness();
    const result = await runScenario(
      makeRun("S01", { ip: "10.1.1.1", productId: 7 }),
      h.ctx,
      h.actors,
    );

    expect(h.restartDemoApi).toHaveBeenCalledWith({});
    expect(h.attacks).toHaveLength(1);
    const attack = h.attacks[0];
    expect(attack.baseUrl).toBe(DEMO_API);
    expect(attack.path).toBe("/api/products/7");
    expect(attack.ip).toBe("10.1.1.1");
    expect(attack.headers["User-Agent"]).toBe("python-requests/2.32.3");
    expect(attack.headers.Accept).toBe("*/*");
    expect(attack.headers).not.toHaveProperty("Accept-Language");
    expect(attack.traceId).toMatch(W3C_TRACE_ID);
    expect(attack.traceId).not.toBe("0".repeat(32));
    expect(result.evaluatedTraceId).toBe(attack.traceId);
    expect(result.allTraceIds).toEqual([attack.traceId]);
    expect(result.expectCounts).toEqual({ raspEvents: 1 });
  });

  it("zera a demo-api antes de qualquer tráfego", async () => {
    const h = makeHarness();
    await runScenario(makeRun("S01", { ip: "10.1.1.1", productId: 7 }), h.ctx, h.actors);
    expect(h.log[0]).toBe("restart");
  });

  it("S02 com 25 ids: 25 ataques, mesmo IP, e avalia o traceId da 21ª", async () => {
    const h = makeHarness();
    const productIds = Array.from({ length: 25 }, (_, i) => 100 + i);
    const result = await runScenario(
      makeRun("S02", { ip: "10.2.2.2", productIds }, { requests: 25, evaluatedRequestIndex: 20 }),
      h.ctx,
      h.actors,
    );

    expect(h.attacks).toHaveLength(25);
    expect(new Set(h.attacks.map((a) => a.ip))).toEqual(new Set(["10.2.2.2"]));
    expect(h.attacks.map((a) => a.path)).toEqual(productIds.map((id) => `/api/products/${id}`));
    for (const attack of h.attacks) {
      expect(attack.headers["User-Agent"]).toContain("Chrome/131");
      expect(attack.headers["User-Agent"]).toContain("Windows");
      expect(attack.headers.Accept).toBe("text/html,application/json");
      expect(attack.headers).not.toHaveProperty("Accept-Language");
    }
    const traceIds = h.attacks.map((a) => a.traceId);
    expect(new Set(traceIds).size).toBe(25);
    expect(result.allTraceIds).toEqual(traceIds);
    expect(result.evaluatedTraceId).toBe(traceIds[20]);
  });

  it("S02 usa a 21ª como padrão mesmo sem evaluatedRequestIndex", async () => {
    const h = makeHarness();
    const productIds = Array.from({ length: 21 }, (_, i) => i + 1);
    const result = await runScenario(makeRun("S02", { ip: "10.2.2.2", productIds }), h.ctx, h.actors);
    expect(result.evaluatedTraceId).toBe(h.attacks[20].traceId);
  });

  it("S03 com 61: 61 ataques no mesmo path e avalia a 61ª", async () => {
    const h = makeHarness();
    const result = await runScenario(
      makeRun("S03", { ip: "10.3.3.3", productId: 9, count: 61 }, { requests: 61, evaluatedRequestIndex: 60 }),
      h.ctx,
      h.actors,
    );

    expect(h.attacks).toHaveLength(61);
    expect(new Set(h.attacks.map((a) => a.path))).toEqual(new Set(["/api/products/9"]));
    expect(new Set(h.attacks.map((a) => a.ip))).toEqual(new Set(["10.3.3.3"]));
    for (const attack of h.attacks) {
      expect(attack.headers).not.toHaveProperty("Accept-Language");
      expect(attack.headers["User-Agent"]).toContain("Chrome/131");
    }
    expect(new Set(h.attacks.map((a) => a.traceId)).size).toBe(61);
    expect(result.evaluatedTraceId).toBe(h.attacks[60].traceId);
    expect(result.allTraceIds).toHaveLength(61);
  });

  it("S04: reinicia a demo-api em modo monitor e usa a receita de S01", async () => {
    const h = makeHarness();
    await runScenario(makeRun("S04", { ip: "10.4.4.4", productId: 3 }), h.ctx, h.actors);

    expect(h.restartDemoApi).toHaveBeenCalledWith({ RASP_MODE: "monitor" });
    expect(h.attacks).toHaveLength(1);
    expect(h.attacks[0].headers["User-Agent"]).toBe("python-requests/2.32.3");
    expect(h.attacks[0].headers).not.toHaveProperty("Accept-Language");
  });

  it("S05: reinicia com RASP_BLOCK_THRESHOLD e envia UA de bot com Accept e Accept-Language", async () => {
    const h = makeHarness();
    await runScenario(makeRun("S05", { ip: "10.5.5.5", productId: 4, threshold: 47 }), h.ctx, h.actors);

    expect(h.restartDemoApi).toHaveBeenCalledTimes(1);
    expect(h.restartDemoApi).toHaveBeenCalledWith({ RASP_BLOCK_THRESHOLD: "47" });
    expect(h.attacks).toHaveLength(1);
    const headers = h.attacks[0].headers;
    expect(headers["User-Agent"]).toBe("python-requests/2.32.3");
    expect(headers.Accept).toBe("text/html,application/json");
    expect(headers["Accept-Language"]).toBe("pt-BR,pt;q=0.9");
  });

  it("S13: um ataque de bot por IP e avalia o último", async () => {
    const h = makeHarness();
    const ips = ["10.0.0.1", "10.0.0.2", "10.0.0.3", "10.0.0.4", "10.0.0.5", "10.0.0.6", "10.0.0.7"];
    const result = await runScenario(
      makeRun("S13", { ips, productId: 12 }, { requests: 7, evaluatedRequestIndex: 6 }),
      h.ctx,
      h.actors,
    );

    expect(h.attacks.map((a) => a.ip)).toEqual(ips);
    expect(new Set(h.attacks.map((a) => a.path))).toEqual(new Set(["/api/products/12"]));
    for (const attack of h.attacks) {
      expect(attack.headers["User-Agent"]).toBe("python-requests/2.32.3");
    }
    expect(result.evaluatedTraceId).toBe(h.attacks[6].traceId);
    expect(result.allTraceIds).toHaveLength(7);
  });

  it("falha com mensagem clara se o índice avaliado não existe", async () => {
    const h = makeHarness();
    await expect(
      runScenario(
        makeRun("S02", { ip: "10.2.2.2", productIds: [1, 2, 3] }, { requests: 3, evaluatedRequestIndex: 20 }),
        h.ctx,
        h.actors,
      ),
    ).rejects.toThrow(/fora do intervalo/);
  });
});

describe("runScenario — APM", () => {
  it("S06: background traces /ok e depois 1 trace com closedPortUrl", async () => {
    const h = makeHarness();
    const result = await runScenario(
      makeRun("S06", { background: 10 }, { requests: 11, evaluatedRequestIndex: 10 }),
      h.ctx,
      h.actors,
    );

    expect(h.traces).toHaveLength(11);
    const background = h.traces.slice(0, 10);
    for (const t of background) {
      expect(t.calls).toEqual([{ url: `${FIXTURE}/ok` }]);
    }
    expect(h.traces[10].calls).toEqual([{ url: CLOSED }]);
    for (const t of h.traces) {
      expect(t.opts).toMatchObject({ endpoint: INGEST, apiKey: "test-key" });
    }
    expect(result.allTraceIds).toHaveLength(11);
    // o trace avaliado é o do erro, que é o último a ser criado
    expect(result.evaluatedTraceId).toBe(result.allTraceIds[10]);
    expect(new Set(result.allTraceIds).size).toBe(11);
    expect(result.expectCounts).toEqual({ events: 1 });
    // nenhum trace de fundo começa depois do trace de erro
    const returned = await Promise.all(
      h.rawActors.instrumentedTrace.mock.results.map((r) => r.value as Promise<string>),
    );
    expect(returned[10]).toBe(result.evaluatedTraceId);
    expect(h.attacks).toHaveLength(0);
  });

  it("S07 e S08: trace de erro com `errors` chamadas à porta fechada", async () => {
    for (const scenario of ["S07", "S08"] as const) {
      const h = makeHarness();
      const result = await runScenario(
        makeRun(scenario, { background: 20, errors: 3 }, { requests: 21, evaluatedRequestIndex: 20 }),
        h.ctx,
        h.actors,
      );
      expect(h.traces).toHaveLength(21);
      expect(h.traces[20].calls).toEqual([{ url: CLOSED }, { url: CLOSED }, { url: CLOSED }]);
      expect(result.expectCounts).toEqual({ events: 3 });
      expect(result.evaluatedTraceId).toBe(result.allTraceIds[20]);
    }
  });

  it("S09: espera gapSeconds com ctx.sleep entre as rajadas e avalia a segunda", async () => {
    const h = makeHarness();
    const result = await runScenario(
      makeRun(
        "S09",
        { background: 20, errors: 3, gapSeconds: 90, errors2: 4 },
        { requests: 22, evaluatedRequestIndex: 21 },
      ),
      h.ctx,
      h.actors,
    );

    expect(h.sleep).toHaveBeenCalledTimes(1);
    expect(h.sleep).toHaveBeenCalledWith(90_000);
    expect(h.restartDemoApi).toHaveBeenCalledTimes(1);

    const sleepAt = h.log.indexOf("sleep:90000");
    const traceLog = h.log.map((entry, i) => ({ entry, i })).filter((x) => x.entry === "trace");
    expect(traceLog).toHaveLength(22);
    expect(traceLog[20].i).toBeLessThan(sleepAt); // primeira rajada antes do intervalo
    expect(traceLog[21].i).toBeGreaterThan(sleepAt); // segunda rajada depois do intervalo
    expect(h.traces[20].calls).toHaveLength(3);
    expect(h.traces[21].calls).toHaveLength(4);
    expect(result.allTraceIds).toHaveLength(22);
    expect(result.evaluatedTraceId).toBe(result.allTraceIds[21]);
    expect(result.expectCounts).toEqual({ events: 4 });
  });

  it("S10: 1 trace com /slow?ms=N", async () => {
    const h = makeHarness();
    const result = await runScenario(makeRun("S10", { ms: 640 }), h.ctx, h.actors);

    expect(h.traces).toHaveLength(1);
    expect(h.traces[0].calls).toEqual([{ url: `${FIXTURE}/slow?ms=640` }]);
    expect(result.allTraceIds).toHaveLength(1);
    expect(result.expectCounts).toEqual({ events: 1 });
  });

  it("S11: ingestão direta de 1 evento warn com durationMs, sem processo filho", async () => {
    const h = makeHarness();
    const result = await runScenario(
      makeRun("S11", { durationMs: 42, message: "cache lento" }),
      h.ctx,
      h.actors,
    );

    expect(h.traces).toHaveLength(0);
    expect(h.attacks).toHaveLength(0);
    expect(h.ingested).toHaveLength(1);
    const { event, apiKey, url } = h.ingested[0];
    expect(apiKey).toBe("test-key");
    expect(url).toBe(INGEST);
    expect(event).toMatchObject({ level: "warn", durationMs: 42, message: "cache lento" });
    expect(event.traceId).toMatch(W3C_TRACE_ID);
    expect(event.spanId).toMatch(/^[0-9a-f]{16}$/);
    expect(Number.isNaN(Date.parse(event.timestamp))).toBe(false);
    expect(result.evaluatedTraceId).toBe(event.traceId);
    expect(result.expectCounts).toEqual({ events: 1 });
  });

  it("S12: traduz as chamadas ok/slow para URLs do fixture", async () => {
    const h = makeHarness();
    const result = await runScenario(
      makeRun("S12", { calls: [{ kind: "ok" }, { kind: "slow", ms: 499 }, { kind: "ok" }] }),
      h.ctx,
      h.actors,
    );

    expect(h.traces).toHaveLength(1);
    expect(h.traces[0].calls).toEqual([
      { url: `${FIXTURE}/ok` },
      { url: `${FIXTURE}/slow?ms=499` },
      { url: `${FIXTURE}/ok` },
    ]);
    expect(result.expectCounts).toEqual({ events: 3 });
  });
});

describe("runScenario — S14", () => {
  it("não gera tráfego e devolve o traceId dos parâmetros", async () => {
    const h = makeHarness();
    const traceId = "4bf92f3577b34da6a3ce929d0e0e4736";
    const result = await runScenario(makeRun("S14", { traceId }), h.ctx, h.actors);

    expect(h.rawActors.instrumentedTrace).not.toHaveBeenCalled();
    expect(h.rawActors.attackRequest).not.toHaveBeenCalled();
    expect(h.rawActors.ingestDirect).not.toHaveBeenCalled();
    expect(result).toEqual({ evaluatedTraceId: traceId, allTraceIds: [traceId], expectCounts: {} });
  });
});
