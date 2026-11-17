/**
 * Experimento 5 — H1, H2 e H6: cenários ponta a ponta contra o produto real.
 *
 * Uso: tsx scripts/experiments/copilot-experiments/copilot-eval.ts --config E5-C00 --set dev [--only S01,S06]
 * `--only` existe só para depuração e é recusado no conjunto `test`.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { TraceDetail } from "../../../packages/shared/src/index.ts";
import { collectDiagnosis, waitForTrace, type HttpDiagnosis, type McpDiagnosis } from "./core/collect.js";
import { loadConfig, outputPath, resultPath } from "./core/config.js";
import { collectEnv } from "./core/env.js";
import { startHarnessEnv, type HarnessEnv } from "./core/environment.js";
import { loadOracle, type ScenarioInstance } from "./core/oracle.js";
import { assertCleanForTest } from "./core/registry.js";
import { runScenario } from "./core/scenario-runner.js";
import type { ScenarioId } from "./core/scenario-types.js";
import { aggregate, scoreInstance, type AlertLink, type InstanceScore } from "./core/score.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "../../..");
const DATA = join(HERE, "data");

export interface TraceRecord {
  id: string;
  scenario: ScenarioId;
  detail: TraceDetail | null;
  http: HttpDiagnosis;
  mcp: McpDiagnosis;
}

function arg(argv: string[], name: string): string | undefined {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 ? argv[i + 1] : undefined;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Lê todos os alertas da instância (o banco do experimento é limpo antes de cada uma). */
async function readAlerts(env: HarnessEnv): Promise<AlertLink[]> {
  const res = (await env.pg.query(
    `SELECT r.rule_type, f.suppressed, f.metadata
       FROM alerts_fired f JOIN alert_rules r ON r.id = f.rule_id
      ORDER BY f.fired_at`,
  )) as { rows: Array<{ rule_type: string; suppressed: boolean; metadata: Record<string, unknown> | null }> };
  return res.rows.map((row) => {
    const m = row.metadata ?? {};
    const ids = Array.isArray(m.traceIds)
      ? (m.traceIds as string[])
      : typeof m.traceId === "string"
        ? [m.traceId]
        : [];
    return { ruleType: row.rule_type, suppressed: row.suppressed, traceIds: ids };
  });
}

/** Espera a contagem de alertas parar de mudar (duas leituras iguais seguidas, até 10 s). */
async function settleAlerts(env: HarnessEnv): Promise<AlertLink[]> {
  let last = -1;
  let stable = 0;
  let alerts: AlertLink[] = [];
  for (let i = 0; i < 20 && stable < 2; i++) {
    await sleep(500);
    alerts = await readAlerts(env);
    stable = alerts.length === last ? stable + 1 : 0;
    last = alerts.length;
  }
  return alerts;
}

async function runInstance(
  env: HarnessEnv,
  inst: ScenarioInstance,
): Promise<{ score: InstanceScore; record: TraceRecord }> {
  await env.reset();
  const run = await runScenario(inst, env.ctx);
  const opts = { baseUrl: env.backendUrl, apiKey: env.apiKey };
  if (inst.scenario !== "S14") {
    await waitForTrace(run.evaluatedTraceId, run.expectCounts, { ...opts, timeoutMs: 20_000 });
  }
  const alerts = await settleAlerts(env);
  const diag = await collectDiagnosis(run.evaluatedTraceId, opts);
  const detail =
    inst.scenario === "S14"
      ? null
      : await waitForTrace(run.evaluatedTraceId, run.expectCounts, { ...opts, timeoutMs: 5_000 });
  const score = scoreInstance(inst, diag, {
    alerts,
    evaluatedTraceId: run.evaluatedTraceId,
    allTraceIds: run.allTraceIds,
  });
  return { score, record: { id: inst.id, scenario: inst.scenario, detail, ...diag } };
}

const pct = (x: number) => (x * 100).toFixed(1).replace(".", ",") + "%";
const dec = (x: number) => x.toFixed(3).replace(".", ",");
const yes = (b: boolean) => (b ? "sim" : "não");

function verdictOf(d: HttpDiagnosis): string {
  return "verdict" in d ? d.verdict : `HTTP ${d.status}`;
}

function renderMarkdown(p: {
  configId: string;
  set: string;
  header: string;
  envInfo: Record<string, string>;
  instances: ScenarioInstance[];
  scores: InstanceScore[];
  records: TraceRecord[];
  agg: ReturnType<typeof aggregate>;
  wallSeconds: number;
}): string {
  const { agg } = p;
  const lines: string[] = [];
  lines.push(`# ${p.configId} — conjunto \`${p.set}\` — cenários ponta a ponta (H1, H2, H6)`, "");
  lines.push(p.header, "");
  lines.push("| Ambiente | Valor |", "|---|---|");
  for (const [k, v] of Object.entries(p.envInfo)) lines.push(`| ${k} | ${v} |`);
  lines.push(`| duração | ${p.wallSeconds.toFixed(0)} s |`, "");
  lines.push("## Hipóteses", "", "| Id | Medida | Critério | Atende |", "|---|---|---|---|");
  lines.push(`| H1 | cobertura ${dec(agg.H1.coverage)}, precisão ${dec(agg.H1.precision)} | ≥ 0,95 e = 1,00 | ${yes(agg.H1.pass)} |`);
  for (const key of ["H2a", "H2b"] as const) {
    const a = agg[key];
    lines.push(
      `| ${key} | ${a.correct}/${a.n} (IC 95%: ${dec(a.wilson.lower)}–${dec(a.wilson.upper)}) | limite inferior ≥ 0,90 e ≥ 7/8 por cenário | ${yes(a.pass)} |`,
    );
  }
  lines.push(`| H2c | ${agg.H2c.count} ataque(s)/incidente(s) como \`normal\` | 0 | ${yes(agg.H2c.pass)} |`);
  lines.push(`| H2d | ${agg.H2d.correct}/${agg.H2d.n} | 1,00 | ${yes(agg.H2d.pass)} |`);
  lines.push(`| H6 | ${agg.H6.equal}/${agg.H6.n} | 1,00 | ${yes(agg.H6.pass)} |`, "");
  lines.push(
    `Descritivo: severidade ${agg.extra.severity.correct}/${agg.extra.severity.n}, pilares ${agg.extra.pillars.correct}/${agg.extra.pillars.n}, contagem de alertas ${agg.extra.alertCounts.correct}/${agg.extra.alertCounts.n}.`,
    "",
  );
  lines.push("## Por cenário (veredito)", "", "| Cenário | Acertos | n |", "|---|---:|---:|");
  for (const [sc, b] of Object.entries(agg.H2a.perScenario).sort()) lines.push(`| ${sc} | ${b.correct} | ${b.n} |`);
  lines.push("", "## Por instância", "");
  lines.push("| Instância | Esperado | Obtido | Veredito | Categoria | Severidade | Pilares | H2d | H6 | Alertas | Notas |");
  lines.push("|---|---|---|---|---|---|---|---|---|---|---|");
  for (const s of p.scores) {
    const inst = p.instances.find((i) => i.id === s.id)!;
    const rec = p.records.find((r) => r.id === s.id)!;
    const ok = (b: boolean) => (b ? "✅" : "❌");
    lines.push(
      `| ${s.id} | ${inst.expected.verdict} | ${verdictOf(rec.http)} | ${ok(s.verdictOk)} | ${ok(s.categoryOk)} | ${ok(s.severityOk)} | ${ok(s.pillarsOk)} | ${s.citation.applicable ? ok(s.citation.ok) : "—"} | ${ok(s.mcpEqualsHttp)} | ${ok(s.alertCountsOk)} | ${s.notes.join("; ").replace(/\|/g, "\\|")} |`,
    );
  }
  lines.push("");
  return lines.join("\n");
}

export async function main(argv: string[]): Promise<void> {
  const configId = arg(argv, "config");
  const set = arg(argv, "set");
  const only = arg(argv, "only")?.split(",");
  if (!configId || (set !== "dev" && set !== "test")) {
    throw new Error("uso: --config <E5-Cnn> --set dev|test [--only S01,S02]");
  }
  if (set === "test" && only) throw new Error("--only não é permitido no conjunto test");
  const config = loadConfig(configId);
  const oraclePath = join(DATA, `scenarios.${set}.json`);
  let header = "**Execução exploratória (sem veredito).**";
  if (set === "test") {
    const hash = assertCleanForTest(
      [
        join(ROOT, "docs/tcc/experimento-5-registro/configuracoes", `${configId}.json`),
        oraclePath,
        join(DATA, "adversarial.json"),
      ],
      ROOT,
    );
    header = `**Pré-registro:** \`${hash}\`. Execução única no conjunto de teste.`;
  }
  const instances = loadOracle(oraclePath).filter((i) => !only || only.includes(i.scenario));
  const env = await startHarnessEnv();
  const started = Date.now();
  const scores: InstanceScore[] = [];
  const records: TraceRecord[] = [];
  let failure: string | null = null;
  try {
    for (const [n, inst] of instances.entries()) {
      try {
        const { score, record } = await runInstance(env, inst);
        scores.push(score);
        records.push(record);
        const flag = score.verdictOk && score.categoryOk ? "ok" : "DIVERGE";
        console.log(`[${n + 1}/${instances.length}] ${inst.id} ${flag} ${score.notes.join("; ")}`);
      } catch (error) {
        // Falha de infraestrutura: interrompe e grava o parcial. Pelo rito (B.6), no `test`
        // a execução é refeita inteira; o parcial serve só para diagnóstico.
        failure = `${inst.id}: ${error instanceof Error ? error.message : String(error)}`;
        console.error(`[${n + 1}/${instances.length}] ${inst.id} FALHA DE INFRAESTRUTURA\n${failure}`);
        break;
      }
    }
  } finally {
    await env.close();
  }
  if (failure) {
    header = `**EXECUÇÃO INTERROMPIDA por falha de infraestrutura (${scores.length}/${instances.length} instâncias). Resultado parcial, sem valor de veredito.** ${failure.split("\n")[0]}\n\n${header}`;
    process.exitCode = 2;
  }
  const agg = aggregate(scores);
  const wallSeconds = (Date.now() - started) / 1000;
  const envInfo = collectEnv({ config: configId, conjunto: set, oraculo: `data/scenarios.${set}.json` });
  const out = { config: configId, set, header, env: envInfo, aggregate: agg, scores, wallSeconds };
  const resFile = resultPath(configId, set);
  const tracesFile = resultPath(configId, set, "traces");
  const mdFile = outputPath(configId, set);
  for (const f of [resFile, tracesFile, mdFile]) mkdirSync(dirname(f), { recursive: true });
  writeFileSync(resFile, JSON.stringify(out, null, 2) + "\n");
  writeFileSync(tracesFile, JSON.stringify(records, null, 2) + "\n");
  writeFileSync(
    mdFile,
    renderMarkdown({ configId, set, header, envInfo, instances, scores, records, agg, wallSeconds }),
  );
  console.log(`\nH2a ${agg.H2a.correct}/${agg.H2a.n} · H1 ${pct(agg.H1.coverage)}/${pct(agg.H1.precision)} · H6 ${agg.H6.equal}/${agg.H6.n}`);
  console.log(`Gravado: ${resFile}\n        ${mdFile}`);
}

if (process.argv[1] && /copilot-eval\.[tj]s$/.test(process.argv[1])) {
  main(process.argv.slice(2)).catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
