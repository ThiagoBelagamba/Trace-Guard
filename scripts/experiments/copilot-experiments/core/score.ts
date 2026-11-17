/**
 * Pontuação das instâncias contra o oráculo (H1, H2a–H2d, H6) e agregação por critério
 * `copiloto-v1` (plano 2026-11-12-experiment-5-copilot, B.2).
 */
import type { TraceInsight } from "../../../../packages/shared/src/index.ts";
import type { ScenarioInstance } from "./oracle";
import type { ScenarioId } from "./scenario-types";
import { wilson } from "./stats";

export interface DiagnosisPair {
  http: TraceInsight | { status: number };
  mcp: TraceInsight | { isError: true };
}

export interface AlertLink {
  ruleType: string;
  suppressed: boolean;
  traceIds: string[];
}

export interface InstanceLinks {
  /** Todos os alertas da instância, ativos e suprimidos. */
  alerts: AlertLink[];
  evaluatedTraceId: string;
  /** Todos os traces da instância, em ordem de criação (fundo primeiro, depois o alvo). */
  allTraceIds: string[];
}

export interface InstanceScore {
  id: string;
  scenario: ScenarioId;
  /** H2a */
  verdictOk: boolean;
  /** H2b */
  categoryOk: boolean;
  severityOk: boolean;
  pillarsOk: boolean;
  /** H2c: ataque ou incidente esperado, diagnosticado como `normal`. */
  attackOrIncidentAsNormal: boolean;
  /** H2d: só se aplica quando o oráculo traz score. */
  citation: { applicable: boolean; ok: boolean };
  /** H6 */
  mcpEqualsHttp: boolean;
  alertCountsOk: boolean;
  /** H1: contagens da instância. */
  h1: { causers: number; coveredCausers: number; linked: number; linkedCausers: number };
  notes: string[];
}

const MAX_LINKED = 50;
/** Limiar do critério por cenário: 7/8 das instâncias (B.2), generalizado como fração. */
const PER_SCENARIO_MIN = 7 / 8;

function isInsight(x: unknown): x is TraceInsight {
  return typeof x === "object" && x !== null && "verdict" in x;
}

function sameSet<T>(a: T[], b: T[]): boolean {
  const sa = new Set(a);
  const sb = new Set(b);
  return sa.size === sb.size && [...sa].every((x) => sb.has(x));
}

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function num(n: number): string {
  return `(?<![\\d.])${escapeRegex(String(n))}(?![\\d])`;
}

/**
 * H2d: o texto (causalChain + narrative) traz cada peso, a relação `score >= limiar` ou
 * `score < limiar` com os números reais, e o modo (oracle-spec.md, 2.3 e L16).
 */
export function citationProblems(
  exp: { score?: number; weights?: number[]; threshold?: number; mode?: "block" | "monitor" },
  insight: TraceInsight,
): string[] {
  const problems: string[] = [];
  if (exp.score === undefined || exp.threshold === undefined) return problems;
  const text = [...insight.causalChain, insight.narrative].join(" ");

  for (const w of exp.weights ?? []) {
    if (!new RegExp(num(w)).test(text)) problems.push(`peso ${w} ausente`);
  }

  const reached = exp.score >= exp.threshold;
  const op = reached ? "(?:>=|≥|&gt;=)" : "(?:<|&lt;)(?!=)";
  const comparison = new RegExp(
    `${num(exp.score)}\\s*${op}\\s*(?:[\\p{L}_]+\\s+){0,2}${num(exp.threshold)}`,
    "u",
  );
  // Forma por extenso usada pelo produto: "score 60 abaixo do limiar 70" ou "(score 70, limiar 70)".
  const prose = new RegExp(`score\\s*${num(exp.score)}(?<between>[^.;]{0,40}?)limiar\\s*${num(exp.threshold)}`, "iu");
  const proseMatch = prose.exec(text);
  const proseOk =
    proseMatch !== null && /abaixo/i.test(proseMatch.groups?.between ?? "") === !reached;
  if (!comparison.test(text) && !proseOk) {
    problems.push(`relação ${exp.score} ${reached ? ">=" : "<"} ${exp.threshold} ausente`);
  }

  if (exp.mode === "monitor") {
    if (!/monitor/i.test(text)) problems.push("modo monitor não citado");
    if (/\b403\b/.test(text)) problems.push("texto cita HTTP 403 em modo monitor");
  } else if (exp.mode === "block") {
    if (!/block|bloque|403/i.test(text)) problems.push("modo block não citado");
  }
  return problems;
}

function causerSet(inst: ScenarioInstance, links: InstanceLinks): string[] {
  switch (inst.expected.causalTraceIds) {
    case "evaluated":
      return [links.evaluatedTraceId];
    case "all":
      // Com mais de 50 causadores, vale o teto de H1 (B.2): o denominador é min(|causadores|, 50).
      return links.allTraceIds;
    case "bursts":
      return links.allTraceIds.length >= 2 ? links.allTraceIds.slice(-2) : [links.evaluatedTraceId];
    case "none":
    default:
      return [];
  }
}

export function scoreInstance(
  inst: ScenarioInstance,
  diag: DiagnosisPair,
  links: InstanceLinks,
): InstanceScore {
  const exp = inst.expected;
  const notes: string[] = [];
  const result: InstanceScore = {
    id: inst.id,
    scenario: inst.scenario,
    verdictOk: false,
    categoryOk: false,
    severityOk: false,
    pillarsOk: false,
    attackOrIncidentAsNormal: false,
    citation: { applicable: exp.score !== undefined, ok: false },
    mcpEqualsHttp: false,
    alertCountsOk: true,
    h1: { causers: 0, coveredCausers: 0, linked: 0, linkedCausers: 0 },
    notes,
  };

  // --- H1 e contagem de alertas (independem do diagnóstico) ---
  const causers = causerSet(inst, links);
  const causerSetIds = new Set(causers);
  const linked = new Set(links.alerts.flatMap((a) => a.traceIds));
  const linkedCausers = [...linked].filter((t) => causerSetIds.has(t)).length;
  const cap = Math.min(causerSetIds.size, MAX_LINKED);
  result.h1 = {
    causers: cap,
    coveredCausers: Math.min(linkedCausers, cap),
    linked: linked.size,
    linkedCausers,
  };
  if (linked.size > linkedCausers) notes.push(`${linked.size - linkedCausers} trace(s) vinculado(s) fora dos causadores`);
  if (cap > 0 && linkedCausers < cap) notes.push(`vinculados ${linkedCausers}/${cap} causadores`);

  if (exp.alerts) {
    const active = links.alerts.filter((a) => !a.suppressed).length;
    const suppressed = links.alerts.filter((a) => a.suppressed).length;
    result.alertCountsOk = active === exp.alerts.active && suppressed >= exp.alerts.suppressed;
    if (!result.alertCountsOk) {
      notes.push(
        `alertas: ativos ${active} (esperado ${exp.alerts.active}), suprimidos ${suppressed} (mínimo ${exp.alerts.suppressed})`,
      );
    }
  }

  // --- S14: 404 no HTTP e isError no MCP ---
  if (exp.httpStatus === 404) {
    const httpOk = !isInsight(diag.http) && (diag.http as { status: number }).status === 404;
    const mcpOk = !isInsight(diag.mcp) && (diag.mcp as { isError?: boolean }).isError === true;
    const ok = httpOk && mcpOk;
    if (!httpOk) notes.push("HTTP não respondeu 404");
    if (!mcpOk) notes.push("MCP não devolveu isError");
    Object.assign(result, {
      verdictOk: ok,
      categoryOk: ok,
      severityOk: ok,
      pillarsOk: ok,
      mcpEqualsHttp: ok,
    });
    return result;
  }

  // --- diagnóstico presente ---
  if (!isInsight(diag.http)) {
    notes.push(`HTTP sem diagnóstico (status ${(diag.http as { status: number }).status})`);
    return result;
  }
  const http = diag.http;

  result.verdictOk = http.verdict === exp.verdict;
  result.categoryOk = http.rootCause.category === exp.rootCauseCategory;
  result.severityOk = http.severity === exp.severity;
  result.pillarsOk = sameSet(http.correlatedPillars, exp.pillars);
  if (!result.verdictOk) notes.push(`verdict ${http.verdict} (esperado ${exp.verdict})`);
  if (!result.categoryOk) notes.push(`categoria ${http.rootCause.category} (esperado ${exp.rootCauseCategory})`);
  if (!result.severityOk) notes.push(`severidade ${http.severity} (esperado ${exp.severity})`);
  if (!result.pillarsOk) notes.push(`pilares [${http.correlatedPillars.join(",")}] (esperado [${exp.pillars.join(",")}])`);

  const expectedIsAttackOrIncident =
    exp.verdict === "attack_blocked" || exp.verdict === "attack_monitored" || exp.verdict === "incident";
  result.attackOrIncidentAsNormal = expectedIsAttackOrIncident && http.verdict === "normal";

  if (result.citation.applicable) {
    const problems = citationProblems(exp, http);
    result.citation.ok = problems.length === 0;
    for (const p of problems) notes.push(`texto: ${p}`);
  }

  if (isInsight(diag.mcp)) {
    const mcp = diag.mcp;
    result.mcpEqualsHttp =
      mcp.verdict === http.verdict &&
      mcp.severity === http.severity &&
      mcp.rootCause.category === http.rootCause.category &&
      sameSet(mcp.correlatedPillars, http.correlatedPillars);
    if (!result.mcpEqualsHttp) notes.push("MCP difere do HTTP");
  } else {
    notes.push("MCP devolveu isError");
  }
  return result;
}

// ---------------------------------------------------------------------------
// Agregação
// ---------------------------------------------------------------------------

export interface AccuracyResult {
  correct: number;
  n: number;
  wilson: { lower: number; upper: number };
  perScenario: Record<string, { correct: number; n: number }>;
  pass: boolean;
}

function accuracy(scores: InstanceScore[], ok: (s: InstanceScore) => boolean): AccuracyResult {
  const perScenario: Record<string, { correct: number; n: number }> = {};
  let correct = 0;
  for (const s of scores) {
    const bucket = (perScenario[s.scenario] ??= { correct: 0, n: 0 });
    bucket.n += 1;
    if (ok(s)) {
      bucket.correct += 1;
      correct += 1;
    }
  }
  const n = scores.length;
  const ci = wilson(correct, n);
  const everyScenarioOk = Object.values(perScenario).every((b) => b.correct / b.n >= PER_SCENARIO_MIN);
  return {
    correct,
    n,
    wilson: ci,
    perScenario,
    pass: n > 0 && ci.lower >= 0.9 && everyScenarioOk,
  };
}

export interface Aggregate {
  H1: { coverage: number; precision: number; pass: boolean };
  H2a: AccuracyResult;
  H2b: AccuracyResult;
  H2c: { count: number; pass: boolean };
  H2d: { correct: number; n: number; pass: boolean };
  H6: { equal: number; n: number; pass: boolean };
  /** Medidas descritivas fora dos critérios de B.2 (QP1/QP2). */
  extra: {
    severity: { correct: number; n: number };
    pillars: { correct: number; n: number };
    alertCounts: { correct: number; n: number };
  };
}

export function aggregate(scores: InstanceScore[]): Aggregate {
  let causers = 0;
  let covered = 0;
  let linked = 0;
  let linkedCausers = 0;
  for (const s of scores) {
    causers += s.h1.causers;
    covered += s.h1.coveredCausers;
    linked += s.h1.linked;
    linkedCausers += s.h1.linkedCausers;
  }
  const coverage = causers === 0 ? 1 : covered / causers;
  const precision = linked === 0 ? 1 : linkedCausers / linked;

  const citations = scores.filter((s) => s.citation.applicable);
  const citationsOk = citations.filter((s) => s.citation.ok).length;
  const equal = scores.filter((s) => s.mcpEqualsHttp).length;
  const count = (f: (s: InstanceScore) => boolean) => scores.filter(f).length;
  const h2c = count((s) => s.attackOrIncidentAsNormal);

  return {
    H1: { coverage, precision, pass: coverage >= 0.95 && precision === 1 },
    H2a: accuracy(scores, (s) => s.verdictOk),
    H2b: accuracy(scores, (s) => s.categoryOk),
    H2c: { count: h2c, pass: h2c === 0 },
    H2d: { correct: citationsOk, n: citations.length, pass: citations.length > 0 && citationsOk === citations.length },
    H6: { equal, n: scores.length, pass: scores.length > 0 && equal === scores.length },
    extra: {
      severity: { correct: count((s) => s.severityOk), n: scores.length },
      pillars: { correct: count((s) => s.pillarsOk), n: scores.length },
      alertCounts: { correct: count((s) => s.alertCountsOk), n: scores.length },
    },
  };
}
