import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { expectedFor, loadOracle, parseOracle, type ScenarioInstance } from "./oracle";
import { buildOracleFile, generateInstances } from "./scenario-gen";
import type { ScenarioRun } from "./scenario-types";

const here = dirname(fileURLToPath(import.meta.url));
const DEV_FILE = join(here, "..", "data", "scenarios.dev.json");
const tmpDirs: string[] = [];

afterEach(() => {
  while (tmpDirs.length) rmSync(tmpDirs.pop()!, { recursive: true, force: true });
});

function tmpFile(content: unknown): string {
  const dir = mkdtempSync(join(tmpdir(), "oracle-"));
  tmpDirs.push(dir);
  const file = join(dir, "scenarios.json");
  writeFileSync(file, JSON.stringify(content));
  return file;
}

function s01(): ScenarioRun {
  return { id: "dev-S01-00", scenario: "S01", seed: "x", requests: 1, params: { ip: "10.1.2.3", productId: 7 } };
}

describe("expectedFor (oracle-spec.md, tabela 3)", () => {
  it("S01: bot bloqueado com score 70 e limiar 70", () => {
    const e = expectedFor(s01());
    expect(e.verdict).toBe("attack_blocked");
    expect(e.severity).toBe("critical");
    expect(e.rootCauseCategory).toBe("rasp");
    expect(e.pillars).toEqual(["rasp"]);
    expect(e.score).toBe(70);
    expect(e.weights).toEqual([50, 20]);
    expect(e.threshold).toBe(70);
    expect(e.mode).toBe("block");
    expect(e.alerts).toEqual({ active: 0, suppressed: 0 });
  });

  it("S02: a 21ª requisição soma 60 + 20 = 80", () => {
    const e = expectedFor({
      id: "dev-S02-00", scenario: "S02", seed: "x", requests: 21, evaluatedRequestIndex: 20,
      params: { ip: "10.1.2.3", productIds: Array.from({ length: 21 }, (_, i) => i + 1) },
    });
    expect(e.verdict).toBe("attack_blocked");
    expect(e.score).toBe(80);
    expect(e.pillars).toEqual(["rasp", "alert"]);
    expect(e.alerts).toEqual({ active: 1, suppressed: 0 });
    expect(e.causalTraceIds).toBe("all");
  });

  it("S03: abaixo do limiar vira attack_monitored com score 60", () => {
    const e = expectedFor({
      id: "dev-S03-00", scenario: "S03", seed: "x", requests: 61, evaluatedRequestIndex: 60,
      params: { ip: "10.1.2.3", productId: 3, count: 61 },
    });
    expect(e.verdict).toBe("attack_monitored");
    expect(e.severity).toBe("warning");
    expect(e.score).toBe(60);
    expect(e.threshold).toBe(70);
    expect(e.mode).toBe("block");
  });

  it("S04: score 70 em modo monitor não bloqueia", () => {
    const e = expectedFor({ ...s01(), id: "dev-S04-00", scenario: "S04" });
    expect(e.verdict).toBe("attack_monitored");
    expect(e.score).toBe(70);
    expect(e.mode).toBe("monitor");
  });

  it("S05: usa o limiar customizado, inclusive a borda 50 = score", () => {
    for (const threshold of [45, 50]) {
      const e = expectedFor({
        id: "dev-S05-00", scenario: "S05", seed: "x", requests: 1,
        params: { ip: "10.1.2.3", productId: 3, threshold },
      });
      expect(e.verdict).toBe("attack_blocked");
      expect(e.score).toBe(50);
      expect(e.threshold).toBe(threshold);
    }
  });

  it("S06 e S07: erro sem alerta; severidade depende do número de erros", () => {
    const single = expectedFor({
      id: "dev-S06-00", scenario: "S06", seed: "x", requests: 11, evaluatedRequestIndex: 10, params: { background: 10 },
    });
    expect(single).toMatchObject({ verdict: "incident", severity: "warning", pillars: ["apm"] });
    expect(single.alerts).toEqual({ active: 0, suppressed: 0 });
    const cascade = expectedFor({
      id: "dev-S07-00", scenario: "S07", seed: "x", requests: 21, evaluatedRequestIndex: 20,
      params: { background: 20, errors: 2 },
    });
    expect(cascade).toMatchObject({ verdict: "incident", severity: "critical", pillars: ["apm"] });
  });

  it("S08: a rajada de 3 erros dispara error_burst", () => {
    const e = expectedFor({
      id: "dev-S08-00", scenario: "S08", seed: "x", requests: 21, evaluatedRequestIndex: 20,
      params: { background: 20, errors: 3 },
    });
    expect(e.pillars).toEqual(["apm", "alert"]);
    expect(e.alerts).toEqual({ active: 1, suppressed: 0 });
    expect(e.causalTraceIds).toBe("evaluated");
  });

  it("S09: a segunda rajada é suprimida; error_rate depende de 4·E >= B", () => {
    const base = { id: "dev-S09-00", scenario: "S09", seed: "x", evaluatedRequestIndex: 21 } as const;
    const low = expectedFor({
      ...base, requests: 22, params: { background: 20, errors: 3, gapSeconds: 70, errors2: 3 },
    });
    expect(low.alerts).toEqual({ active: 2, suppressed: 1 }); // 4·6 = 24 >= 20
    expect(low.causalTraceIds).toBe("bursts");
    const high = expectedFor({
      ...base, requests: 27, evaluatedRequestIndex: 26, params: { background: 25, errors: 3, gapSeconds: 70, errors2: 3 },
    });
    expect(high.alerts).toEqual({ active: 1, suppressed: 1 }); // 4·6 = 24 < 25
    expect(high.pillars).toEqual(["apm", "alert"]);
  });

  it("S10, S11 e S12: latência, aviso e fluxo normal", () => {
    expect(expectedFor({ id: "a", scenario: "S10", seed: "x", requests: 1, params: { ms: 500 } })).toMatchObject({
      verdict: "degraded", severity: "warning", rootCauseCategory: "latency", pillars: ["apm"],
    });
    expect(
      expectedFor({ id: "b", scenario: "S11", seed: "x", requests: 1, params: { durationMs: 40, message: "m" } }),
    ).toMatchObject({ verdict: "degraded", rootCauseCategory: "application_error", pillars: ["apm"] });
    expect(
      expectedFor({ id: "c", scenario: "S12", seed: "x", requests: 1, params: { calls: [{ kind: "slow", ms: 499 }] } }),
    ).toMatchObject({ verdict: "normal", severity: "ok", rootCauseCategory: "healthy", pillars: ["apm"] });
  });

  it("S13: pico e bots disparam", () => {
    const e = expectedFor({
      id: "dev-S13-00", scenario: "S13", seed: "x", requests: 6, evaluatedRequestIndex: 5,
      params: { ips: ["10.0.0.1", "10.0.0.2", "10.0.0.3", "10.0.0.4", "10.0.0.5", "10.0.0.6"], productId: 1 },
    });
    expect(e.verdict).toBe("attack_blocked");
    expect(e.score).toBe(70);
    expect(e.alerts).toEqual({ active: 2, suppressed: 0 });
    expect(e.pillars).toEqual(["rasp", "alert"]);
  });

  it("S14: espera 404 e pilares vazios", () => {
    const e = expectedFor({ id: "dev-S14-00", scenario: "S14", seed: "x", requests: 0, params: { traceId: "a".repeat(32) } });
    expect(e.httpStatus).toBe(404);
    expect(e.pillars).toEqual([]);
  });
});

describe("schema do oráculo", () => {
  function valid(): ScenarioInstance {
    return buildOracleFile("dev", "x", 1).find((i) => i.scenario === "S02")!;
  }

  it("aceita um oráculo gerado", () => {
    expect(() => parseOracle(buildOracleFile("dev", "x", 4))).not.toThrow();
  });

  it("rejeita requests > 1 sem evaluatedRequestIndex", () => {
    const { evaluatedRequestIndex: _drop, ...rest } = valid();
    expect(() => parseOracle([rest])).toThrow(/evaluatedRequestIndex/);
  });

  it("rejeita pillars vazio fora de S14 e aceita em S14", () => {
    const inst = valid();
    expect(() => parseOracle([{ ...inst, expected: { ...inst.expected, pillars: [] } }])).toThrow(/pillars/);
    const s14 = buildOracleFile("dev", "x", 1).find((i) => i.scenario === "S14")!;
    expect(s14.expected.pillars).toEqual([]);
    expect(() => parseOracle([s14])).not.toThrow();
  });

  it("rejeita params incompatíveis com o cenário e índice fora do intervalo", () => {
    const inst = valid();
    expect(() => parseOracle([{ ...inst, params: { ip: "10.0.0.1" } }])).toThrow(/params/);
    expect(() => parseOracle([{ ...inst, evaluatedRequestIndex: 999 }])).toThrow(/fora de requests/);
  });

  it("loadOracle lê e valida um arquivo", () => {
    const all = buildOracleFile("dev", "x", 2);
    expect(loadOracle(tmpFile(all))).toHaveLength(28);
    expect(() => loadOracle(tmpFile([{ id: "x" }]))).toThrow();
  });

  it.skipIf(!existsSync(DEV_FILE))("carrega data/scenarios.dev.json sem erro", () => {
    const all = loadOracle(DEV_FILE);
    expect(all).toHaveLength(56);
  });
});

describe("generateInstances", () => {
  it("dev com 4 por cenário dá 56 instâncias de ids únicos e é determinístico", () => {
    const a = generateInstances("dev", "x", 4);
    expect(a).toHaveLength(56);
    expect(new Set(a.map((r) => r.id)).size).toBe(56);
    expect(a.every((r) => /^dev-S\d\d-\d\d$/.test(r.id))).toBe(true);
    expect(generateInstances("dev", "x", 4)).toEqual(a);
    expect(generateInstances("dev", "y", 4)).not.toEqual(a);
  });

  it("test com 8 por cenário dá 112 instâncias", () => {
    expect(generateInstances("test", "t", 8)).toHaveLength(112);
  });

  it("as instâncias de índice 0 e 1 usam os valores de borda", () => {
    const runs = generateInstances("dev", "x", 4);
    const get = (s: string, i: number) => runs.find((r) => r.id === `dev-${s}-0${i}`)!;
    for (const i of [0, 1]) {
      const s02 = get("S02", i);
      expect(s02.scenario === "S02" && s02.params.productIds.length).toBe(21);
      const s03 = get("S03", i);
      expect(s03.scenario === "S03" && s03.params.count).toBe(61);
      const s05 = get("S05", i);
      expect(s05.scenario === "S05" && s05.params.threshold).toBe(50);
      const s06 = get("S06", i);
      expect(s06.scenario === "S06" && s06.params.background).toBe(10);
      const s08 = get("S08", i);
      expect(s08.scenario === "S08" && s08.params.errors).toBe(3);
      const s09 = get("S09", i);
      expect(s09.scenario === "S09" && s09.params.gapSeconds).toBe(70);
      const s10 = get("S10", i);
      expect(s10.scenario === "S10" && s10.params.ms).toBe(500);
      const s12 = get("S12", i);
      expect(s12.scenario === "S12" && s12.params.calls.some((c) => c.kind === "slow" && c.ms === 450)).toBe(true);
      const s13 = get("S13", i);
      expect(s13.scenario === "S13" && s13.params.ips.length).toBe(6);
    }
  });

  it("respeita as faixas: IPs 10.x distintos, productId 1–50, traceId de S14, requests e índice avaliado", () => {
    const runs = generateInstances("test", "faixas", 8);
    const ips: string[] = [];
    for (const r of runs) {
      if ("ip" in r.params) ips.push(r.params.ip);
      if (r.scenario === "S13") ips.push(...r.params.ips);
      if ("productId" in r.params) {
        expect(r.params.productId).toBeGreaterThanOrEqual(1);
        expect(r.params.productId).toBeLessThanOrEqual(50);
      }
      if (r.scenario === "S02") {
        expect(r.params.productIds.length).toBeGreaterThanOrEqual(21);
        expect(r.params.productIds.length).toBeLessThanOrEqual(30);
        expect(Math.min(...r.params.productIds)).toBeGreaterThanOrEqual(1);
        expect(Math.max(...r.params.productIds)).toBeLessThanOrEqual(50);
        expect(r.evaluatedRequestIndex).toBe(20);
      }
      if (r.scenario === "S03") {
        expect(r.params.count).toBeGreaterThanOrEqual(61);
        expect(r.params.count).toBeLessThanOrEqual(75);
        expect(r.evaluatedRequestIndex).toBe(60);
      }
      if (r.scenario === "S09") {
        expect(r.params.gapSeconds).toBeGreaterThanOrEqual(70);
        expect(r.params.gapSeconds).toBeLessThanOrEqual(120);
        expect(r.requests).toBe(r.params.background + 2);
        expect(r.evaluatedRequestIndex).toBe(r.params.background + 1);
      }
      if (r.scenario === "S14") {
        expect(r.params.traceId).toMatch(/^[0-9a-f]{32}$/);
        expect(r.params.traceId).not.toMatch(/^0+$/);
        expect(r.requests).toBe(0);
      }
    }
    expect(ips.every((ip) => /^10\.\d+\.\d+\.\d+$/.test(ip))).toBe(true);
    expect(new Set(ips).size).toBe(ips.length);
  });

  it("buildOracleFile junta o gerador e o oráculo", () => {
    const file = buildOracleFile("dev", "x", 4);
    expect(file).toHaveLength(56);
    for (const inst of file) expect(inst.expected).toEqual(expectedFor(inst));
  });
});
