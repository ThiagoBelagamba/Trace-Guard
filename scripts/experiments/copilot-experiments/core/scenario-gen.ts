/**
 * Gerador das instâncias D5-S (plano 2026-11-12-experiment-5-copilot, B.3.3).
 * Cada instância sorteia seus parâmetros com createRng(seed + ':' + cenário + ':' + i).
 * As instâncias de índice 0 e 1 de cada cenário usam os valores de borda da coluna
 * "Bordas obrigatórias". O oráculo vem de expectedFor (oracle-spec.md).
 */
import { expectedFor, type ScenarioInstance } from "./oracle";
import { createRng, intBetween, pick } from "./rng";
import type { FixtureCall, ScenarioId, ScenarioRun } from "./scenario-types";

export type ScenarioSet = "dev" | "test";

export const SCENARIO_ORDER: ScenarioId[] = [
  "S01", "S02", "S03", "S04", "S05", "S06", "S07",
  "S08", "S09", "S10", "S11", "S12", "S13", "S14",
];

/** Quantas instâncias de cada cenário (a partir do índice 0) usam o valor de borda. */
const BORDER_COUNT = 2;

const WARN_MESSAGES = [
  "cache miss ratio above expected",
  "retrying upstream call after soft failure",
  "deprecated endpoint used by client",
  "connection pool close to saturation",
  "slow consumer detected on queue",
  "fallback configuration loaded",
];

const HEX = "0123456789abcdef";

function randomIp(rng: () => number, used: Set<string>): string {
  for (let attempt = 0; attempt < 10_000; attempt++) {
    const ip = `10.${intBetween(rng, 1, 254)}.${intBetween(rng, 1, 254)}.${intBetween(rng, 1, 254)}`;
    if (!used.has(ip)) {
      used.add(ip);
      return ip;
    }
  }
  throw new Error("randomIp: espaço de IPs esgotado");
}

/** 32 dígitos hexadecimais, sem ser o traceId nulo do W3C (o primeiro dígito nunca é 0). */
function randomTraceId(rng: () => number): string {
  let id = HEX[intBetween(rng, 1, 15)];
  for (let i = 1; i < 32; i++) id += HEX[intBetween(rng, 0, 15)];
  return id;
}

function randomCall(rng: () => number): FixtureCall {
  return rng() < 0.5 ? { kind: "ok" } : { kind: "slow", ms: intBetween(rng, 100, 450) };
}

function makeRun(
  scenario: ScenarioId,
  i: number,
  set: ScenarioSet,
  seed: string,
  used: Set<string>,
): ScenarioRun {
  const instanceSeed = `${seed}:${scenario}:${i}`;
  const rng = createRng(instanceSeed);
  const border = i < BORDER_COUNT;
  const id = `${set}-${scenario}-${String(i).padStart(2, "0")}`;
  const base = { id, seed: instanceSeed };

  switch (scenario) {
    case "S01":
      return {
        ...base, scenario, requests: 1,
        params: { ip: randomIp(rng, used), productId: intBetween(rng, 1, 50) },
      };
    case "S02": {
      const n = border ? 21 : intBetween(rng, 21, 30);
      const start = intBetween(rng, 1, 50 - n + 1);
      return {
        ...base, scenario, requests: n, evaluatedRequestIndex: 20,
        params: {
          ip: randomIp(rng, used),
          productIds: Array.from({ length: n }, (_, k) => start + k),
        },
      };
    }
    case "S03": {
      const count = border ? 61 : intBetween(rng, 61, 75);
      return {
        ...base, scenario, requests: count, evaluatedRequestIndex: 60,
        params: { ip: randomIp(rng, used), productId: intBetween(rng, 1, 50), count },
      };
    }
    case "S04":
      return {
        ...base, scenario, requests: 1,
        params: { ip: randomIp(rng, used), productId: intBetween(rng, 1, 50) },
      };
    case "S05":
      return {
        ...base, scenario, requests: 1,
        params: {
          ip: randomIp(rng, used),
          productId: intBetween(rng, 1, 50),
          threshold: border ? 50 : intBetween(rng, 45, 50),
        },
      };
    case "S06": {
      const background = border ? 10 : intBetween(rng, 10, 15);
      return {
        ...base, scenario, requests: background + 1, evaluatedRequestIndex: background,
        params: { background },
      };
    }
    case "S07": {
      const background = intBetween(rng, 20, 25);
      return {
        ...base, scenario, requests: background + 1, evaluatedRequestIndex: background,
        params: { background, errors: 2 },
      };
    }
    case "S08": {
      const background = intBetween(rng, 20, 25);
      const errors = border ? 3 : intBetween(rng, 3, 4);
      return {
        ...base, scenario, requests: background + 1, evaluatedRequestIndex: background,
        params: { background, errors },
      };
    }
    case "S09": {
      const background = intBetween(rng, 20, 25);
      const errors = intBetween(rng, 3, 4);
      const gapSeconds = border ? 70 : intBetween(rng, 70, 120);
      const errors2 = intBetween(rng, 3, 4);
      return {
        ...base, scenario, requests: background + 2, evaluatedRequestIndex: background + 1,
        params: { background, errors, gapSeconds, errors2 },
      };
    }
    case "S10":
      return {
        ...base, scenario, requests: 1,
        params: { ms: border ? 500 : intBetween(rng, 500, 900) },
      };
    case "S11":
      return {
        ...base, scenario, requests: 1,
        params: { durationMs: intBetween(rng, 10, 100), message: pick(rng, WARN_MESSAGES) },
      };
    case "S12": {
      const calls = Array.from({ length: intBetween(rng, 1, 3) }, () => randomCall(rng));
      if (border) calls[intBetween(rng, 0, calls.length - 1)] = { kind: "slow", ms: 450 };
      return { ...base, scenario, requests: 1, params: { calls } };
    }
    case "S13": {
      const n = border ? 6 : intBetween(rng, 6, 8);
      const ips = Array.from({ length: n }, () => randomIp(rng, used));
      return {
        ...base, scenario, requests: n, evaluatedRequestIndex: n - 1,
        params: { ips, productId: intBetween(rng, 1, 50) },
      };
    }
    case "S14":
      return { ...base, scenario, requests: 0, params: { traceId: randomTraceId(rng) } };
  }
}

/**
 * Gera `perScenario` instâncias de cada um dos 14 cenários. A ordem de execução é sorteada
 * (semente `<seed>:order`) e registrada na ordem do vetor devolvido.
 */
export function generateInstances(set: ScenarioSet, seed: string, perScenario: number): ScenarioRun[] {
  if (!Number.isInteger(perScenario) || perScenario < 1) {
    throw new Error(`generateInstances: perScenario inválido: ${perScenario}`);
  }
  const used = new Set<string>();
  const runs: ScenarioRun[] = [];
  for (const scenario of SCENARIO_ORDER) {
    for (let i = 0; i < perScenario; i++) runs.push(makeRun(scenario, i, set, seed, used));
  }
  const orderRng = createRng(`${seed}:order`);
  for (let k = runs.length - 1; k > 0; k--) {
    const j = intBetween(orderRng, 0, k);
    [runs[k], runs[j]] = [runs[j], runs[k]];
  }
  return runs;
}

export function buildOracleFile(set: ScenarioSet, seed: string, perScenario: number): ScenarioInstance[] {
  return generateInstances(set, seed, perScenario).map(
    (run) => ({ ...run, expected: expectedFor(run) }) as ScenarioInstance,
  );
}
