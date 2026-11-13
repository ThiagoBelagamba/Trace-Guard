import { describe, expect, it } from "vitest";
import type { TraceInsight } from "../../../../packages/shared/src/index.ts";
import type { ScenarioInstance } from "./oracle";
import { buildOracleFile } from "./scenario-gen";
import {
  aggregate,
  citationProblems,
  scoreInstance,
  type AlertLink,
  type DiagnosisPair,
  type InstanceLinks,
  type InstanceScore,
} from "./score";

// --- construção de um diagnóstico idêntico ao esperado -------------------------------------

function traceIdsOf(inst: ScenarioInstance): string[] {
  const n = Math.max(inst.requests, 1);
  const prefix = inst.id.replace(/\W/g, "");
  return Array.from({ length: n }, (_, k) => `${prefix}${String(k).padStart(3, "0")}`.padStart(32, "0"));
}

function perfectLinks(inst: ScenarioInstance): InstanceLinks {
  const all = traceIdsOf(inst);
  const evaluated = all[inst.evaluatedRequestIndex ?? 0];
  let causers: string[] = [];
  if (inst.expected.causalTraceIds === "evaluated") causers = [evaluated];
  else if (inst.expected.causalTraceIds === "all") causers = all.slice(-50);
  else if (inst.expected.causalTraceIds === "bursts") causers = all.slice(-2);
  const alerts: AlertLink[] = [];
  for (let k = 0; k < (inst.expected.alerts?.active ?? 0); k++) {
    alerts.push({ ruleType: "rule", suppressed: false, traceIds: causers });
  }
  for (let k = 0; k < (inst.expected.alerts?.suppressed ?? 0); k++) {
    alerts.push({ ruleType: "rule", suppressed: true, traceIds: causers });
  }
  return { alerts, evaluatedTraceId: evaluated, allTraceIds: all };
}

function citationText(inst: ScenarioInstance): string[] {
  const e = inst.expected;
  if (e.score === undefined || e.threshold === undefined || !e.weights) return ["Sem pontuação RASP."];
  const relation = e.score >= e.threshold ? ">=" : "<";
  const sum = `${e.weights.join(" + ")} = ${e.score} ${relation} ${e.threshold}`;
  const action =
    e.mode === "monitor"
      ? "Modo monitor: a requisição foi apenas registrada."
      : e.verdict === "attack_blocked"
        ? "Requisição interceptada com HTTP 403."
        : "Modo block: score abaixo do limiar, a requisição não foi bloqueada.";
  return [`Middleware RASP somou ${sum}.`, action];
}

function perfectInsight(inst: ScenarioInstance, links = perfectLinks(inst)): TraceInsight {
  return {
    traceId: links.evaluatedTraceId,
    verdict: inst.expected.verdict,
    severity: inst.expected.severity,
    headline: "h",
    narrative: "n",
    rootCause: { category: inst.expected.rootCauseCategory, summary: "s", service: "demo-api", spanId: null },
    causalChain: citationText(inst),
    recommendations: [],
    correlatedPillars: [...inst.expected.pillars],
    source: "causal-engine",
    generatedAt: "2026-11-12T00:00:00.000Z",
  };
}

function perfectDiag(inst: ScenarioInstance, links = perfectLinks(inst)): DiagnosisPair {
  if (inst.expected.httpStatus === 404) return { http: { status: 404 }, mcp: { isError: true } };
  const insight = perfectInsight(inst, links);
  return { http: insight, mcp: { ...insight } };
}

function scoreAll(
  instances: ScenarioInstance[],
  tweak?: (inst: ScenarioInstance, d: DiagnosisPair, l: InstanceLinks) => void,
): InstanceScore[] {
  return instances.map((inst) => {
    const links = perfectLinks(inst);
    const diag = perfectDiag(inst, links);
    tweak?.(inst, diag, links);
    return scoreInstance(inst, diag, links);
  });
}

const oracle = buildOracleFile("dev", "score-seed", 8); // 112 instâncias
const byScenario = (s: string) => oracle.filter((i) => i.scenario === s);

describe("scoreInstance + aggregate", () => {
  it("diagnóstico idêntico ao esperado pontua 1 em tudo e passa todos os critérios", () => {
    expect(oracle).toHaveLength(112);
    const scores = scoreAll(oracle);
    for (const s of scores) {
      expect(s.notes, s.id).toEqual([]);
      expect(s.verdictOk && s.categoryOk && s.severityOk && s.pillarsOk && s.mcpEqualsHttp && s.alertCountsOk).toBe(true);
    }
    const agg = aggregate(scores);
    expect(agg.H1).toEqual({ coverage: 1, precision: 1, pass: true });
    expect(agg.H2a.correct).toBe(112);
    expect(agg.H2a.wilson.lower).toBeGreaterThan(0.96);
    expect(agg.H2a.pass).toBe(true);
    expect(agg.H2b.pass).toBe(true);
    expect(agg.H2c).toEqual({ count: 0, pass: true });
    expect(agg.H2d.pass).toBe(true);
    expect(agg.H2d.n).toBe(48); // S01–S05 e S13, 8 cada
    expect(agg.H6).toEqual({ equal: 112, n: 112, pass: true });
    expect(agg.extra.severity.correct).toBe(112);
    expect(agg.extra.pillars.correct).toBe(112);
    expect(agg.extra.alertCounts.correct).toBe(112);
  });

  it("veredito normal num ataque incrementa H2c e reprova", () => {
    const s01 = byScenario("S01")[0];
    const scores = scoreAll([s01], (_i, d) => {
      (d.http as TraceInsight).verdict = "normal";
    });
    expect(scores[0].verdictOk).toBe(false);
    expect(scores[0].attackOrIncidentAsNormal).toBe(true);
    const agg = aggregate(scores);
    expect(agg.H2c).toEqual({ count: 1, pass: false });
  });

  it("degraded diagnosticado como normal não conta em H2c", () => {
    const s10 = byScenario("S10")[0];
    const scores = scoreAll([s10], (_i, d) => {
      (d.http as TraceInsight).verdict = "normal";
    });
    expect(scores[0].attackOrIncidentAsNormal).toBe(false);
  });

  it("score citado diferente zera H2d", () => {
    const s01 = byScenario("S01")[0];
    const scores = scoreAll([s01], (_i, d) => {
      (d.http as TraceInsight).causalChain = ["Middleware RASP somou 50 + 20 = 60 >= 70.", "Requisição interceptada com HTTP 403."];
    });
    expect(scores[0].citation).toEqual({ applicable: true, ok: false });
    expect(aggregate(scores).H2d).toMatchObject({ correct: 0, n: 1, pass: false });
  });

  it("alerta vinculado a trace fora de causalTraceIds reduz a precisão de H1", () => {
    const s08 = byScenario("S08")[0];
    expect(s08.expected.causalTraceIds).toBe("evaluated");
    const scores = scoreAll([s08], (_i, _d, l) => {
      l.alerts[0] = { ...l.alerts[0], traceIds: [l.evaluatedTraceId, l.allTraceIds[0]] };
    });
    const agg = aggregate(scores);
    expect(agg.H1.coverage).toBe(1);
    expect(agg.H1.precision).toBe(0.5);
    expect(agg.H1.pass).toBe(false);
  });

  it("alerta que não aponta para o causador reduz a cobertura de H1", () => {
    const s13 = byScenario("S13")[0];
    const scores = scoreAll([s13], (_i, _d, l) => {
      for (const a of l.alerts) a.traceIds = a.traceIds.slice(0, 3);
    });
    const agg = aggregate(scores);
    expect(agg.H1.precision).toBe(1);
    expect(agg.H1.coverage).toBeLessThan(0.95);
    expect(agg.H1.pass).toBe(false);
  });

  it("em S03 o teto de 50 vínculos não derruba a cobertura", () => {
    const s03 = byScenario("S03").find((i) => i.scenario === "S03" && i.params.count > 50)!;
    const scores = scoreAll([s03]);
    expect(scores[0].h1.causers).toBe(50);
    expect(aggregate(scores).H1.coverage).toBe(1);
  });

  it("alerta onde não se espera nenhum conta como falso positivo em H1", () => {
    const s01 = byScenario("S01")[0];
    const scores = scoreAll([s01], (_i, _d, l) => {
      l.alerts.push({ ruleType: "error_rate", suppressed: false, traceIds: [l.evaluatedTraceId] });
    });
    expect(scores[0].alertCountsOk).toBe(false);
    expect(aggregate(scores).H1.precision).toBe(0);
  });

  it("S09: causadores são as duas rajadas", () => {
    const s09 = byScenario("S09")[0];
    const scores = scoreAll([s09]);
    expect(scores[0].h1).toMatchObject({ causers: 2, coveredCausers: 2, linked: 2, linkedCausers: 2 });
    const wrong = scoreAll([s09], (_i, _d, l) => {
      for (const a of l.alerts) a.traceIds = [l.allTraceIds[l.allTraceIds.length - 2]]; // só a rajada antiga
    });
    expect(aggregate(wrong).H1.coverage).toBe(0.5);
  });

  it("um cenário com 6/8 faz H2a falhar mesmo com IC global >= 0,90", () => {
    let wrongs = 0;
    const scores = scoreAll(oracle, (inst, d) => {
      if (inst.scenario === "S09" && wrongs < 2) {
        wrongs += 1;
        (d.http as TraceInsight).verdict = "degraded";
      }
    });
    const agg = aggregate(scores);
    expect(agg.H2a.correct).toBe(110);
    expect(agg.H2a.wilson.lower).toBeGreaterThanOrEqual(0.9);
    expect(agg.H2a.perScenario.S09).toEqual({ correct: 6, n: 8 });
    expect(agg.H2a.pass).toBe(false);
    expect(agg.H2b.pass).toBe(true); // a categoria seguiu correta
  });

  it("um cenário com 7/8 ainda passa", () => {
    let wrongs = 0;
    const agg = aggregate(
      scoreAll(oracle, (inst, d) => {
        if (inst.scenario === "S09" && wrongs < 1) {
          wrongs += 1;
          (d.http as TraceInsight).verdict = "degraded";
        }
      }),
    );
    expect(agg.H2a.perScenario.S09).toEqual({ correct: 7, n: 8 });
    expect(agg.H2a.pass).toBe(true);
  });

  it("H6 detecta divergência entre HTTP e MCP (pilares como conjunto)", () => {
    const s02 = byScenario("S02")[0];
    const reordered = scoreAll([s02], (_i, d) => {
      (d.mcp as TraceInsight).correlatedPillars = ["alert", "rasp"];
    });
    expect(reordered[0].mcpEqualsHttp).toBe(true);
    const diverged = scoreAll([s02], (_i, d) => {
      (d.mcp as TraceInsight).severity = "warning";
    });
    expect(diverged[0].mcpEqualsHttp).toBe(false);
    const failed = scoreAll([s02], (_i, d) => {
      d.mcp = { isError: true };
    });
    expect(aggregate(failed).H6).toEqual({ equal: 0, n: 1, pass: false });
  });

  it("S14 exige 404 no HTTP e isError no MCP", () => {
    const s14 = byScenario("S14")[0];
    const ok = scoreAll([s14])[0];
    expect(ok.verdictOk && ok.mcpEqualsHttp).toBe(true);
    const bad = scoreAll([s14], (_i, d) => {
      d.http = { status: 200 };
    })[0];
    expect(bad.verdictOk).toBe(false);
    expect(bad.mcpEqualsHttp).toBe(false);
    const noError = scoreAll([s14], (inst, d) => {
      d.mcp = perfectInsight(inst);
    })[0];
    expect(noError.mcpEqualsHttp).toBe(false);
  });

  it("falha do HTTP em cenário comum pontua zero sem lançar", () => {
    const s01 = byScenario("S01")[0];
    const [s] = scoreAll([s01], (_i, d) => {
      d.http = { status: 500 };
    });
    expect(s.verdictOk).toBe(false);
    expect(s.notes.join(" ")).toMatch(/status 500/);
  });
});

describe("citationProblems (H2d)", () => {
  const exp = { score: 70, weights: [50, 20], threshold: 70, mode: "block" as const };
  const insight = (chain: string[], narrative = ""): TraceInsight => ({
    ...perfectInsight(byScenario("S01")[0]),
    causalChain: chain,
    narrative,
  });

  it("aceita o formato do ADR e o formato da API", () => {
    expect(citationProblems(exp, insight(["50 + 20 = 70 >= 70", "bloqueada"]))).toEqual([]);
    expect(
      citationProblems(
        exp,
        insight([
          "Middleware RASP somou score 70/100: UA (+50) + cabeçalhos (+20).",
          "Ação: interceptada com HTTP 403 (score 70 >= limiar 70).",
        ]),
      ),
    ).toEqual([]);
  });

  it("exige '<' quando abaixo do limiar e rejeita '>=' nesse caso", () => {
    const below = { score: 60, weights: [40, 20], threshold: 70, mode: "block" as const };
    expect(citationProblems(below, insight(["40 + 20 = 60 < 70", "não bloqueada (block)"]))).toEqual([]);
    expect(citationProblems(below, insight(["40 + 20 = 60 >= 70", "bloqueada"]))).not.toEqual([]);
  });

  it("confere o limiar real (S05 com 47) e o modo", () => {
    const s05 = { score: 50, weights: [50], threshold: 47, mode: "block" as const };
    expect(citationProblems(s05, insight(["50 >= 47", "HTTP 403"]))).toEqual([]);
    expect(citationProblems(s05, insight(["50 >= 70", "HTTP 403"]))).not.toEqual([]);
    const monitor = { score: 70, weights: [50, 20], threshold: 70, mode: "monitor" as const };
    expect(citationProblems(monitor, insight(["50 + 20 = 70 >= 70", "modo monitor, apenas registrada"]))).toEqual([]);
    expect(citationProblems(monitor, insight(["50 + 20 = 70 >= 70", "interceptada com HTTP 403"]))).not.toEqual([]);
    expect(citationProblems(monitor, insight(["50 + 20 = 70 >= 70", "registrada"]))).not.toEqual([]);
  });

  it("aceita a forma por extenso do produto e confere a direção da relação", () => {
    const below = { score: 60, weights: [40, 20], threshold: 70, mode: "block" as const };
    expect(
      citationProblems(below, insight(["(+40) + (+20)", "sem bloqueio (score 60 abaixo do limiar 70), modo block"])),
    ).toEqual([]);
    expect(
      citationProblems(below, insight(["(+40) + (+20)", "sem bloqueio (score 60, limiar 70), modo block"])),
    ).not.toEqual([]);
    const monitor = { score: 70, weights: [50, 20], threshold: 70, mode: "monitor" as const };
    expect(
      citationProblems(monitor, insight(["(+50) + (+20)", "registrada em modo monitor (score 70, limiar 70)"])),
    ).toEqual([]);
    expect(
      citationProblems(monitor, insight(["(+50) + (+20)", "registrada em modo monitor (score 70 abaixo do limiar 70)"])),
    ).not.toEqual([]);
  });

  it("não confunde 70 com 170", () => {
    expect(citationProblems(exp, insight(["50 + 20 = 170 >= 70", "block"]))).not.toEqual([]);
  });
});
