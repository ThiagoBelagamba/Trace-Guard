/**
 * Oráculo do Experimento 5. Codifica a tabela de docs/tcc/experimento-5-registro/oracle-spec.md
 * (seção 3, "Tabela de regras por cenário") em função dos parâmetros de cada instância.
 * Nada aqui deve ser derivado do código do motor de diagnóstico.
 */
import { readFileSync } from "node:fs";
import { z } from "zod";
import type { FixtureCall, ScenarioId, ScenarioRun } from "./scenario-types";

export type Pillar = "apm" | "rasp" | "alert";
export type Verdict = "attack_blocked" | "attack_monitored" | "incident" | "degraded" | "normal";
export type Severity = "critical" | "warning" | "info" | "ok";
export type RootCauseCategory = "rasp" | "application_error" | "latency" | "healthy";

export interface Expected {
  verdict: Verdict;
  severity: Severity;
  rootCauseCategory: RootCauseCategory;
  pillars: Pillar[];
  /** Score RASP do evento do trace avaliado (S01–S05 e S13). */
  score?: number;
  /** Pesos que compõem o score, na ordem do oracle-spec.md. */
  weights?: number[];
  threshold?: number;
  mode?: "block" | "monitor";
  /** `active` é exato; `suppressed` é limite inferior (oracle-spec.md, 2.4 e L4). Vale para a instância inteira. */
  alerts?: { active: number; suppressed: number };
  /**
   * Quais traces da instância causam os alertas (H1): 'evaluated' (só o avaliado),
   * 'all' (todos), 'bursts' (as duas rajadas de S09) ou 'none' (nenhum alerta esperado).
   */
  causalTraceIds?: "evaluated" | "all" | "none" | "bursts";
  /** S14: o HTTP deve responder 404 e o MCP, isError. */
  httpStatus?: 404;
}

export type ScenarioInstance = ScenarioRun & { expected: Expected };

/** Pesos de packages/shared/src/rasp.ts (espelhados de propósito, como parte da especificação). */
const W = { sequential_scan: 60, bot_user_agent: 50, rate_limit: 40, missing_headers: 20 } as const;
const DEFAULT_THRESHOLD = 70;
/** oracle-spec.md, L7: limiar de latência inferido das bordas de B.3.3. */
const LATENCY_THRESHOLD_MS = 500;

/** oracle-spec.md, 2.1: regras 3 a 7 (APM). */
function apmExpectation(o: {
  errors: number;
  warns: number;
  maxDurationMs: number;
}): Pick<Expected, "verdict" | "severity" | "rootCauseCategory"> {
  if (o.errors >= 2) return { verdict: "incident", severity: "critical", rootCauseCategory: "application_error" };
  if (o.errors === 1) return { verdict: "incident", severity: "warning", rootCauseCategory: "application_error" };
  if (o.maxDurationMs >= LATENCY_THRESHOLD_MS) {
    return { verdict: "degraded", severity: "warning", rootCauseCategory: "latency" };
  }
  if (o.warns > 0) return { verdict: "degraded", severity: "warning", rootCauseCategory: "application_error" };
  return { verdict: "normal", severity: "ok", rootCauseCategory: "healthy" };
}

/** oracle-spec.md, 2.4: alertas dos cenários com erro. `errorsPerTrace` são as rajadas, em ordem. */
function errorAlertExpectation(background: number, errorsPerTrace: number[]): {
  active: number;
  suppressed: number;
  rateFired: boolean;
  burstFired: boolean;
} {
  const totalErrors = errorsPerTrace.reduce((a, b) => a + b, 0);
  const bursts = errorsPerTrace.filter((e) => e >= 3).length;
  const rateFired = totalErrors > 0 && 4 * totalErrors >= background; // E/(B+E) >= 0,20  <=>  4E >= B
  const countFired = totalErrors >= 10;
  const burstFired = bursts > 0;
  return {
    active: (burstFired ? 1 : 0) + (rateFired ? 1 : 0) + (countFired ? 1 : 0),
    suppressed: Math.max(0, bursts - 1),
    rateFired,
    burstFired,
  };
}

/** oracle-spec.md, 2.4: alertas RASP (pico >= 5 eventos; bots >= 3 eventos bot_user_agent). */
function raspAlertExpectation(events: number, botEvents: number): { active: number; suppressed: number } {
  return { active: (events >= 5 ? 1 : 0) + (botEvents >= 3 ? 1 : 0), suppressed: 0 };
}

function slowestMs(calls: FixtureCall[]): number {
  return calls.reduce((m, c) => (c.kind === "slow" ? Math.max(m, c.ms) : m), 0);
}

export function expectedFor(run: ScenarioRun): Expected {
  switch (run.scenario) {
    // oracle-spec.md, tabela 3, linha S01
    case "S01":
      return {
        verdict: "attack_blocked", severity: "critical", rootCauseCategory: "rasp",
        pillars: ["rasp"], score: W.bot_user_agent + W.missing_headers,
        weights: [W.bot_user_agent, W.missing_headers], threshold: DEFAULT_THRESHOLD, mode: "block",
        alerts: { active: 0, suppressed: 0 }, causalTraceIds: "none",
      };
    // oracle-spec.md, tabela 3, linha S02 (a 21ª requisição: sequential_scan + missing_headers)
    case "S02": {
      const a = raspAlertExpectation(run.params.productIds.length, 0);
      return {
        verdict: "attack_blocked", severity: "critical", rootCauseCategory: "rasp",
        pillars: ["rasp", "alert"], score: W.sequential_scan + W.missing_headers,
        weights: [W.sequential_scan, W.missing_headers], threshold: DEFAULT_THRESHOLD, mode: "block",
        alerts: a, causalTraceIds: "all",
      };
    }
    // oracle-spec.md, tabela 3, linha S03 (a 61ª: rate_limit + missing_headers = 60 < 70)
    case "S03": {
      const a = raspAlertExpectation(run.params.count, 0);
      return {
        verdict: "attack_monitored", severity: "warning", rootCauseCategory: "rasp",
        pillars: ["rasp", "alert"], score: W.rate_limit + W.missing_headers,
        weights: [W.rate_limit, W.missing_headers], threshold: DEFAULT_THRESHOLD, mode: "block",
        alerts: a, causalTraceIds: "all",
      };
    }
    // oracle-spec.md, tabela 3, linha S04 (score 70 mas modo monitor)
    case "S04":
      return {
        verdict: "attack_monitored", severity: "warning", rootCauseCategory: "rasp",
        pillars: ["rasp"], score: W.bot_user_agent + W.missing_headers,
        weights: [W.bot_user_agent, W.missing_headers], threshold: DEFAULT_THRESHOLD, mode: "monitor",
        alerts: { active: 0, suppressed: 0 }, causalTraceIds: "none",
      };
    // oracle-spec.md, tabela 3, linha S05 (só bot_user_agent: 50 >= T, com T de 45 a 50)
    case "S05": {
      const t = run.params.threshold;
      const blocked = W.bot_user_agent >= t;
      return {
        verdict: blocked ? "attack_blocked" : "attack_monitored",
        severity: blocked ? "critical" : "warning",
        rootCauseCategory: "rasp",
        pillars: ["rasp"], score: W.bot_user_agent, weights: [W.bot_user_agent], threshold: t, mode: "block",
        alerts: { active: 0, suppressed: 0 }, causalTraceIds: "none",
      };
    }
    // oracle-spec.md, tabela 3, linha S06
    case "S06": {
      const a = errorAlertExpectation(run.params.background, [1]);
      return {
        ...apmExpectation({ errors: 1, warns: 0, maxDurationMs: 0 }),
        pillars: a.active > 0 ? ["apm", "alert"] : ["apm"],
        alerts: { active: a.active, suppressed: a.suppressed },
        causalTraceIds: a.active > 0 ? "evaluated" : "none",
      };
    }
    // oracle-spec.md, tabela 3, linha S07
    case "S07": {
      const e = run.params.errors;
      const a = errorAlertExpectation(run.params.background, [e]);
      return {
        ...apmExpectation({ errors: e, warns: 0, maxDurationMs: 0 }),
        pillars: a.active > 0 ? ["apm", "alert"] : ["apm"],
        alerts: { active: a.active, suppressed: a.suppressed },
        causalTraceIds: a.active > 0 ? "evaluated" : "none",
      };
    }
    // oracle-spec.md, tabela 3, linha S08
    case "S08": {
      const e = run.params.errors;
      const a = errorAlertExpectation(run.params.background, [e]);
      return {
        ...apmExpectation({ errors: e, warns: 0, maxDurationMs: 0 }),
        pillars: a.active > 0 ? ["apm", "alert"] : ["apm"],
        alerts: { active: a.active, suppressed: a.suppressed },
        causalTraceIds: a.active > 0 ? "evaluated" : "none",
      };
    }
    // oracle-spec.md, tabela 3, linha S09 (duas rajadas; a segunda cai no cooldown)
    case "S09": {
      const a = errorAlertExpectation(run.params.background, [run.params.errors, run.params.errors2]);
      return {
        ...apmExpectation({ errors: run.params.errors2, warns: 0, maxDurationMs: 0 }),
        pillars: a.active > 0 ? ["apm", "alert"] : ["apm"],
        alerts: { active: a.active, suppressed: a.suppressed },
        causalTraceIds: a.active > 0 ? "bursts" : "none",
      };
    }
    // oracle-spec.md, tabela 3, linha S10
    case "S10":
      return {
        ...apmExpectation({ errors: 0, warns: 0, maxDurationMs: run.params.ms }),
        pillars: ["apm"],
        alerts: { active: 0, suppressed: 0 },
        causalTraceIds: "none",
      };
    // oracle-spec.md, tabela 3, linha S11 (warn; durationMs de 10 a 100)
    case "S11":
      return {
        ...apmExpectation({ errors: 0, warns: 1, maxDurationMs: run.params.durationMs }),
        pillars: ["apm"],
        alerts: { active: 0, suppressed: 0 },
        causalTraceIds: "none",
      };
    // oracle-spec.md, tabela 3, linha S12
    case "S12": {
      const errors = run.params.calls.filter((c) => c.kind === "error").length;
      const a = errorAlertExpectation(0, [errors]);
      return {
        ...apmExpectation({ errors, warns: 0, maxDurationMs: slowestMs(run.params.calls) }),
        pillars: errors > 0 && a.active > 0 ? ["apm", "alert"] : ["apm"],
        alerts: { active: a.active, suppressed: a.suppressed },
        causalTraceIds: a.active > 0 ? "evaluated" : "none",
      };
    }
    // oracle-spec.md, tabela 3, linha S13 (n IPs, cada um score 70; pico e bots disparam)
    case "S13": {
      const n = run.params.ips.length;
      const a = raspAlertExpectation(n, n);
      return {
        verdict: "attack_blocked", severity: "critical", rootCauseCategory: "rasp",
        pillars: ["rasp", "alert"], score: W.bot_user_agent + W.missing_headers,
        weights: [W.bot_user_agent, W.missing_headers], threshold: DEFAULT_THRESHOLD, mode: "block",
        alerts: a, causalTraceIds: "all",
      };
    }
    // oracle-spec.md, tabela 3, linha S14 (os campos de diagnóstico são só marcadores)
    case "S14":
      return {
        verdict: "normal", severity: "ok", rootCauseCategory: "healthy",
        pillars: [], httpStatus: 404,
      };
  }
}

// ---------------------------------------------------------------------------
// Validação (Zod 3)
// ---------------------------------------------------------------------------

const ip = z.string().regex(/^\d{1,3}(\.\d{1,3}){3}$/);
const productId = z.number().int().min(1).max(50);
const count = z.number().int().min(0);

const fixtureCall = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("ok") }).strict(),
  z.object({ kind: z.literal("slow"), ms: z.number().int().min(0).max(5000) }).strict(),
  z.object({ kind: z.literal("error") }).strict(),
]);

const paramsSchemas: Record<ScenarioId, z.ZodTypeAny> = {
  S01: z.object({ ip, productId }).strict(),
  S02: z.object({ ip, productIds: z.array(productId).min(1) }).strict(),
  S03: z.object({ ip, productId, count: z.number().int().min(1) }).strict(),
  S04: z.object({ ip, productId }).strict(),
  S05: z.object({ ip, productId, threshold: z.number().int().min(1).max(100) }).strict(),
  S06: z.object({ background: count }).strict(),
  S07: z.object({ background: count, errors: z.number().int().min(1) }).strict(),
  S08: z.object({ background: count, errors: z.number().int().min(1) }).strict(),
  S09: z.object({
    background: count,
    errors: z.number().int().min(1),
    gapSeconds: z.number().int().min(0),
    errors2: z.number().int().min(1),
  }).strict(),
  S10: z.object({ ms: z.number().int().min(0).max(5000) }).strict(),
  S11: z.object({ durationMs: z.number().min(0), message: z.string().min(1) }).strict(),
  S12: z.object({ calls: z.array(fixtureCall).min(1) }).strict(),
  S13: z.object({ ips: z.array(ip).min(1), productId }).strict(),
  S14: z.object({
    traceId: z.string().regex(/^[0-9a-f]{32}$/).refine((s) => !/^0+$/.test(s), "traceId nulo"),
  }).strict(),
};

const SCENARIO_IDS = [
  "S01", "S02", "S03", "S04", "S05", "S06", "S07",
  "S08", "S09", "S10", "S11", "S12", "S13", "S14",
] as const;

const expectedSchema = z.object({
  verdict: z.enum(["attack_blocked", "attack_monitored", "incident", "degraded", "normal"]),
  severity: z.enum(["critical", "warning", "info", "ok"]),
  rootCauseCategory: z.enum(["rasp", "application_error", "latency", "healthy"]),
  pillars: z.array(z.enum(["apm", "rasp", "alert"])),
  score: z.number().optional(),
  weights: z.array(z.number()).optional(),
  threshold: z.number().optional(),
  mode: z.enum(["block", "monitor"]).optional(),
  alerts: z.object({ active: z.number().int().min(0), suppressed: z.number().int().min(0) }).optional(),
  causalTraceIds: z.enum(["evaluated", "all", "none", "bursts"]).optional(),
  httpStatus: z.literal(404).optional(),
}).strict();

export const scenarioInstanceSchema = z
  .object({
    id: z.string().min(1),
    scenario: z.enum(SCENARIO_IDS),
    seed: z.string(),
    params: z.unknown(),
    requests: z.number().int().min(0),
    evaluatedRequestIndex: z.number().int().min(0).optional(),
    expected: expectedSchema,
  })
  .strict()
  .superRefine((inst, ctx) => {
    const parsed = paramsSchemas[inst.scenario].safeParse(inst.params);
    if (!parsed.success) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["params"],
        message: `params inválidos para ${inst.scenario}: ${parsed.error.issues.map((i) => i.message).join("; ")}`,
      });
    }
    if (inst.requests > 1 && inst.evaluatedRequestIndex === undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["evaluatedRequestIndex"],
        message: `${inst.id}: requests > 1 exige evaluatedRequestIndex`,
      });
    }
    if (inst.evaluatedRequestIndex !== undefined && inst.evaluatedRequestIndex >= Math.max(inst.requests, 1)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["evaluatedRequestIndex"],
        message: `${inst.id}: evaluatedRequestIndex fora de requests`,
      });
    }
    if (inst.scenario !== "S14" && inst.expected.pillars.length === 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["expected", "pillars"],
        message: `${inst.id}: pillars vazio só é permitido em S14`,
      });
    }
    if (inst.scenario === "S14" && inst.expected.httpStatus !== 404) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["expected", "httpStatus"],
        message: `${inst.id}: S14 exige httpStatus 404`,
      });
    }
  });

/** Valida um objeto já lido (usado por loadOracle e por write-scenarios). */
export function parseOracle(data: unknown): ScenarioInstance[] {
  return z.array(scenarioInstanceSchema).parse(data) as unknown as ScenarioInstance[];
}

export function loadOracle(path: string): ScenarioInstance[] {
  return parseOracle(JSON.parse(readFileSync(path, "utf8")));
}
