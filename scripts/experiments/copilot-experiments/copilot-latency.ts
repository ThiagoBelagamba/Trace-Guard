/**
 * H5 — latência, cache e limite de custo (plano 2026-11-12-experiment-5-copilot, Task B6, Step 5).
 *
 *   pnpm experiment:copilot:latency --config E5-C00 --set dev [--with-llm]
 *
 * H5a roda em processo sobre os details de `.traces.json`. H5b a H5d exigem `docker compose up -d`
 * e o build de shared e sdk, porque sobem o backend (3101) pelo harness. H5d só roda com
 * `--with-llm` e com o LLM da configuração respondendo.
 */
import { writeFileSync } from "node:fs";
import { performance } from "node:perf_hooks";
import { parseArgs } from "node:util";
import { synthesizeTraceInsight } from "../../../apps/backend/src/traces/insight.ts";
import type { TraceInsight } from "../../../packages/shared/src/index.ts";
import { newSpanId, newTraceId, ingestDirect } from "./core/actors.ts";
import {
  ensureParentDir,
  isMain,
  loadConfig,
  loadTraces,
  outputPath,
  parseSet,
  preflight,
  requireFlag,
  resultPath,
  scenariosPath,
  type CopilotConfig,
  type DataSet,
} from "./core/config.ts";
import { waitForTrace } from "./core/collect.ts";
import { startCountingProxy } from "./core/counting-proxy.ts";
import { startHarnessEnv, type HarnessEnv } from "./core/environment.ts";
import { collectEnv } from "./core/env.ts";
import { loadOracle } from "./core/oracle.ts";
import { createRng, pick } from "./core/rng.ts";
import { runScenario } from "./core/scenario-runner.ts";
import type { ScenarioId } from "./core/scenario-types.ts";
import { percentile } from "./core/stats.ts";

const WARMUP_RUNS = 1_000;
const MEASURED_RUNS = 10_000;
const H5B_REQUESTS = 200;
const H5B_SCENARIOS: ScenarioId[] = ["S01", "S06", "S10"];
/** Traces extras só para H5d (junto com os de H5b somam até 5). */
const H5D_EXTRA_SCENARIOS: ScenarioId[] = ["S07", "S11"];
const PROXY_PORT = 11_999;
const H5C_OPENINGS = 20;
const H5C_DISTINCT = 40;
const H5D_OPENINGS_PER_TRACE = 3;

interface Stats {
  n: number;
  p50: number;
  p95: number;
  p99: number;
}

export interface LatencyResult {
  config: string;
  set: DataSet;
  preRegistrationHash: string | null;
  startedAt: string;
  env: Record<string, string>;
  h5a: {
    details: Array<{ id: string; scenario: string } & Stats>;
    worstP95Ms: number;
    pooled: Stats;
    pass: boolean;
  };
  h5b: null | {
    traces: Array<{ scenario: string; instanceId: string; traceId: string } & Stats>;
    pooled: Stats;
    worstP95Ms: number;
    pass: boolean;
  };
  h5c: null | {
    i: { openings: number; llmCalls: number; sources: Record<string, number>; pass: boolean };
    ii: {
      traces: number;
      elapsedMs: number;
      llmCalls: number;
      rateLimited: number;
      sources: Record<string, number>;
      pass: boolean;
    };
  };
  h5d: null | {
    skippedReason?: string;
    openings: number;
    p50Ms: number;
    p95Ms: number;
    timeouts: number;
    fallbacks: Record<string, number>;
    llmCalls: number;
    warmupMs: number;
  };
}

function stats(values: number[]): Stats {
  return {
    n: values.length,
    p50: percentile(values, 50),
    p95: percentile(values, 95),
    p99: percentile(values, 99),
  };
}

function fmt(ms: number, digits = 3): string {
  return ms.toFixed(digits).replace(".", ",");
}

function mdTable(header: string[], rows: string[][]): string {
  const line = (cells: string[]) => `| ${cells.join(" | ")} |`;
  return [line(header), line(header.map(() => "---")), ...rows.map(line)].join("\n");
}

function verdictText(set: DataSet, pass: boolean): string {
  return set === "dev" ? "exploratório (sem veredito)" : pass ? "atende" : "não atende";
}

// ---------------------------------------------------------------------------
// H5a — em processo
// ---------------------------------------------------------------------------

function measureH5a(records: ReturnType<typeof loadTraces>): LatencyResult["h5a"] {
  const targets = records.filter((r) => r.scenario !== "S14" && r.detail);
  if (targets.length === 0) throw new Error("H5a: nenhum detail em .traces.json");
  let sink = 0;
  const details: LatencyResult["h5a"]["details"] = [];
  const pooledValues: number[] = [];

  for (const record of targets) {
    for (let i = 0; i < WARMUP_RUNS; i++) sink += synthesizeTraceInsight(record.detail).headline.length;
    const times = new Array<number>(MEASURED_RUNS);
    for (let i = 0; i < MEASURED_RUNS; i++) {
      const t0 = performance.now();
      const insight = synthesizeTraceInsight(record.detail);
      times[i] = performance.now() - t0;
      sink += insight.headline.length;
    }
    pooledValues.push(...times);
    details.push({ id: record.id, scenario: record.scenario, ...stats(times) });
  }
  if (sink < 0) console.log(sink); // impede a eliminação do laço pelo otimizador
  const worstP95Ms = Math.max(...details.map((d) => d.p95));
  return { details, worstP95Ms, pooled: stats(pooledValues), pass: worstP95Ms < 1 };
}

// ---------------------------------------------------------------------------
// H5b–H5d — com backend
// ---------------------------------------------------------------------------

interface GeneratedTrace {
  scenario: ScenarioId;
  instanceId: string;
  traceId: string;
}

async function openInsight(
  env: HarnessEnv,
  traceId: string,
): Promise<{ ms: number; status: number; insight: TraceInsight | null }> {
  const t0 = performance.now();
  const res = await fetch(`${env.backendUrl}/api/v1/traces/${traceId}/insight`, {
    headers: { "x-api-key": env.apiKey },
  });
  const body = await res.text();
  const ms = performance.now() - t0;
  let insight: TraceInsight | null = null;
  if (res.status === 200) {
    try {
      insight = JSON.parse(body) as TraceInsight;
    } catch {
      insight = null;
    }
  }
  return { ms, status: res.status, insight };
}

function countBy(values: string[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const v of values) out[v] = (out[v] ?? 0) + 1;
  return out;
}

function sourceOf(insight: TraceInsight | null): string {
  if (!insight) return "sem_resposta";
  return insight.llmFallback ? `fallback:${insight.llmFallback}` : insight.source;
}

async function generateTraces(
  env: HarnessEnv,
  set: DataSet,
  scenarios: ScenarioId[],
  seed: string,
): Promise<GeneratedTrace[]> {
  const oracle = loadOracle(scenariosPath(set));
  const rng = createRng(seed);
  const out: GeneratedTrace[] = [];
  for (const scenario of scenarios) {
    const candidates = oracle.filter((inst) => inst.scenario === scenario);
    if (candidates.length === 0) {
      throw new Error(`scenarios.${set}.json não tem instância de ${scenario}`);
    }
    const instance = pick(rng, candidates);
    const result = await runScenario(instance, env.ctx);
    await waitForTrace(result.evaluatedTraceId, result.expectCounts, {
      baseUrl: env.backendUrl,
      apiKey: env.apiKey,
    });
    out.push({ scenario, instanceId: instance.id, traceId: result.evaluatedTraceId });
  }
  return out;
}

async function measureH5b(env: HarnessEnv, generated: GeneratedTrace[]): Promise<NonNullable<LatencyResult["h5b"]>> {
  const perTrace: NonNullable<LatencyResult["h5b"]>["traces"] = [];
  const pooled: number[] = [];
  for (const trace of generated) {
    for (let i = 0; i < 5; i++) await openInsight(env, trace.traceId); // aquecimento
    const times: number[] = [];
    for (let i = 0; i < H5B_REQUESTS; i++) {
      const r = await openInsight(env, trace.traceId);
      if (r.status !== 200) throw new Error(`H5b: /insight respondeu ${r.status} para ${trace.traceId}`);
      times.push(r.ms);
    }
    pooled.push(...times);
    perTrace.push({ ...trace, ...stats(times) });
  }
  const pooledStats = stats(pooled);
  const worstP95Ms = Math.max(...perTrace.map((t) => t.p95));
  return { traces: perTrace, pooled: pooledStats, worstP95Ms, pass: pooledStats.p95 < 50 && worstP95Ms < 50 };
}

async function ingestInfoTrace(env: HarnessEnv, label: string): Promise<string> {
  const traceId = newTraceId();
  await ingestDirect(
    {
      traceId,
      spanId: newSpanId(),
      service: "copilot-latency",
      level: "info",
      message: label,
      durationMs: 12,
      timestamp: new Date().toISOString(),
    },
    env.apiKey,
    env.ctx.ingestUrl,
  );
  return traceId;
}

async function measureH5c(env: HarnessEnv): Promise<NonNullable<LatencyResult["h5c"]>> {
  const proxy = await startCountingProxy({ port: PROXY_PORT, target: "stub" });
  try {
    const backendEnv = { AI_API_URL: `http://127.0.0.1:${PROXY_PORT}`, AI_MODEL: "stub" };

    // (i) 20 aberturas do mesmo trace: cache com TTL padrão (60 s).
    await env.restartBackend(backendEnv);
    const single = await ingestInfoTrace(env, "h5c-i");
    await waitForTrace(single, { events: 1 }, { baseUrl: env.backendUrl, apiKey: env.apiKey });
    proxy.reset();
    const sourcesI: string[] = [];
    for (let i = 0; i < H5C_OPENINGS; i++) {
      const r = await openInsight(env, single);
      sourcesI.push(sourceOf(r.insight));
    }
    const callsI = proxy.count();

    // (ii) 40 traces distintos abertos em menos de 60 s: limite padrão de 30 chamadas/min.
    await env.restartBackend(backendEnv);
    const ids: string[] = [];
    for (let i = 0; i < H5C_DISTINCT; i++) ids.push(await ingestInfoTrace(env, `h5c-ii-${i}`));
    for (const id of ids) {
      await waitForTrace(id, { events: 1 }, { baseUrl: env.backendUrl, apiKey: env.apiKey });
    }
    proxy.reset();
    const t0 = performance.now();
    const sourcesII: string[] = [];
    for (const id of ids) {
      const r = await openInsight(env, id);
      sourcesII.push(sourceOf(r.insight));
    }
    const elapsedMs = performance.now() - t0;
    const callsII = proxy.count();
    const rateLimited = sourcesII.filter((s) => s === "fallback:rate_limited").length;

    return {
      i: {
        openings: H5C_OPENINGS,
        llmCalls: callsI,
        sources: countBy(sourcesI),
        pass: callsI === 1,
      },
      ii: {
        traces: H5C_DISTINCT,
        elapsedMs,
        llmCalls: callsII,
        rateLimited,
        sources: countBy(sourcesII),
        pass: elapsedMs < 60_000 && callsII === 30 && rateLimited === 10,
      },
    };
  } finally {
    await proxy.close();
  }
}

async function llmResponds(apiUrl: string): Promise<boolean> {
  try {
    const res = await fetch(`${apiUrl.replace(/\/+$/, "")}/models`, { signal: AbortSignal.timeout(5_000) });
    return res.ok;
  } catch {
    return false;
  }
}

async function measureH5d(
  env: HarnessEnv,
  config: CopilotConfig,
  generated: GeneratedTrace[],
): Promise<NonNullable<LatencyResult["h5d"]>> {
  const apiUrl = config.llm.apiUrl.replace(/\/+$/, "");
  const proxy = await startCountingProxy({ port: PROXY_PORT, target: apiUrl });
  try {
    // Aquecimento direto no modelo (fora do proxy), para não medir o carregamento a frio.
    const w0 = performance.now();
    try {
      await fetch(`${apiUrl}/chat/completions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model: config.llm.model,
          max_tokens: 1,
          messages: [{ role: "user", content: "ok" }],
        }),
        signal: AbortSignal.timeout(120_000),
      });
    } catch {
      // o aquecimento é opcional; falhas aparecem nas aberturas como timeout ou erro
    }
    const warmupMs = performance.now() - w0;

    await env.restartBackend({
      AI_API_URL: `http://127.0.0.1:${PROXY_PORT}`,
      AI_MODEL: config.llm.model,
      AI_INSIGHT_CACHE_TTL_MS: "1",
      AI_MAX_CALLS_PER_MINUTE: "1000",
      AI_TIMEOUT_MS: String(config.llm.timeoutMs ?? 10_000),
    });
    proxy.reset();

    const times: number[] = [];
    const sources: string[] = [];
    for (const trace of generated.slice(0, 5)) {
      for (let i = 0; i < H5D_OPENINGS_PER_TRACE; i++) {
        const r = await openInsight(env, trace.traceId);
        times.push(r.ms);
        sources.push(sourceOf(r.insight));
        // TTL de 1 ms: garante que a próxima abertura expire o cache.
        await new Promise((resolve) => setTimeout(resolve, 5));
      }
    }
    const fallbacks = countBy(sources);
    return {
      openings: times.length,
      p50Ms: percentile(times, 50),
      p95Ms: percentile(times, 95),
      timeouts: sources.filter((s) => s === "fallback:timeout").length,
      fallbacks,
      llmCalls: proxy.count(),
      warmupMs,
    };
  } finally {
    await proxy.close();
  }
}

// ---------------------------------------------------------------------------
// Saída
// ---------------------------------------------------------------------------

function buildMarkdown(result: LatencyResult, headerLine: string, config: CopilotConfig): string {
  const set = result.set;
  const lines: string[] = [];
  lines.push("## Experimento 5 — Copiloto Forense: latência, cache e limite (H5)", "");
  lines.push(`Configuração: ${result.config} · ${config.titulo ?? result.config}`);
  lines.push(`Conjunto: ${set} · ${headerLine}`);
  lines.push(
    `Ambiente: ${Object.entries(result.env)
      .map(([key, value]) => `${key}=${value}`)
      .join(" · ")}`,
  );
  lines.push(`Início: ${result.startedAt}`, "");

  const h5a = result.h5a;
  lines.push(`### H5a — \`synthesizeTraceInsight\` em processo (${MEASURED_RUNS} execuções por detail, ${WARMUP_RUNS} de aquecimento)`, "");
  lines.push(
    mdTable(
      ["Detail", "Cenário", "p50 (ms)", "p95 (ms)", "p99 (ms)"],
      h5a.details.map((d) => [d.id, d.scenario, fmt(d.p50, 4), fmt(d.p95, 4), fmt(d.p99, 4)]),
    ),
    "",
  );
  lines.push(
    `Todos os details: p50 ${fmt(h5a.pooled.p50, 4)} ms · p95 ${fmt(h5a.pooled.p95, 4)} ms · p99 ${fmt(h5a.pooled.p99, 4)} ms.`,
    "",
  );

  const rows: string[][] = [
    ["H5a", "maior p95 entre os details", `${fmt(h5a.worstP95Ms, 4)} ms`, "< 1 ms", verdictText(set, h5a.pass)],
  ];
  if (result.h5b) {
    rows.push([
      "H5b",
      "p95 do /insight sem LLM (agregado e pior trace)",
      `${fmt(result.h5b.pooled.p95, 2)} ms (pior ${fmt(result.h5b.worstP95Ms, 2)} ms)`,
      "< 50 ms",
      verdictText(set, result.h5b.pass),
    ]);
  }
  if (result.h5c) {
    rows.push([
      "H5c (i)",
      `chamadas ao LLM em ${result.h5c.i.openings} aberturas do mesmo trace`,
      String(result.h5c.i.llmCalls),
      "1",
      verdictText(set, result.h5c.i.pass),
    ]);
    rows.push([
      "H5c (ii)",
      `chamadas / rate_limited em ${result.h5c.ii.traces} traces distintos (${fmt(result.h5c.ii.elapsedMs / 1000, 1)} s)`,
      `${result.h5c.ii.llmCalls} / ${result.h5c.ii.rateLimited}`,
      "30 / 10 em < 60 s",
      verdictText(set, result.h5c.ii.pass),
    ]);
  }
  lines.push("### Resumo contra o critério", "");
  lines.push(mdTable(["Id", "Medida", "Resultado", "Critério", "Resultado do critério"], rows), "");

  if (result.h5b) {
    lines.push(`### H5b — \`GET /insight\` sem LLM (${H5B_REQUESTS} requisições por trace)`, "");
    lines.push(
      mdTable(
        ["Cenário", "Instância", "Trace", "p50 (ms)", "p95 (ms)", "p99 (ms)"],
        result.h5b.traces.map((t) => [t.scenario, t.instanceId, t.traceId, fmt(t.p50, 2), fmt(t.p95, 2), fmt(t.p99, 2)]),
      ),
      "",
    );
  } else {
    lines.push("### H5b e H5c", "", "Não executadas (backend indisponível).", "");
  }

  if (result.h5c) {
    lines.push("### H5c — cache e limite de custo (proxy contador → stub, valores padrão)", "");
    lines.push(`(i) origem das respostas: ${JSON.stringify(result.h5c.i.sources)}`);
    lines.push(`(ii) origem das respostas: ${JSON.stringify(result.h5c.ii.sources)}`, "");
  }

  lines.push("### H5d — latência com LLM", "");
  if (result.h5d && !result.h5d.skippedReason) {
    const d = result.h5d;
    lines.push(
      `${config.llm.model}, cache de 1 ms, limite de 1000 chamadas/min, ${d.openings} aberturas (${H5D_OPENINGS_PER_TRACE} por trace). ` +
        `Aquecimento direto no modelo: ${fmt(d.warmupMs / 1000, 1)} s (fora das medidas).`,
      "",
    );
    lines.push(
      mdTable(
        ["Aberturas", "p50 (ms)", "p95 (ms)", "timeouts", "Chamadas ao LLM", "Origem das respostas"],
        [[String(d.openings), fmt(d.p50Ms, 0), fmt(d.p95Ms, 0), String(d.timeouts), String(d.llmCalls), JSON.stringify(d.fallbacks)]],
      ),
      "",
    );
    lines.push("CPU e RAM do Ollama não são medidas por este script; registrar à mão na ficha.", "");
  } else {
    lines.push(result.h5d?.skippedReason ?? "H5d não executada (LLM indisponível)", "");
  }
  return lines.join("\n");
}

export async function main(argv: string[]): Promise<number> {
  const { values } = parseArgs({
    args: argv,
    options: {
      config: { type: "string" },
      set: { type: "string" },
      "with-llm": { type: "boolean", default: false },
    },
    strict: true,
  });
  const configId = requireFlag(values.config, "--config");
  const set = parseSet(values.set);
  const withLlm = values["with-llm"] === true;
  const config = loadConfig(configId);
  const guard = preflight(configId, set);
  console.log(guard.headerLine);

  const seed = set === "dev" ? config.seeds.dev : config.seeds.test;
  if (!seed) throw new Error(`configuração ${configId} não define seeds.${set}`);

  const startedAt = new Date().toISOString();
  const records = loadTraces(configId, set);
  console.log("H5a: medindo synthesizeTraceInsight em processo...");
  const h5a = measureH5a(records);

  const result: LatencyResult = {
    config: configId,
    set,
    preRegistrationHash: guard.hash ?? null,
    startedAt,
    env: collectEnv({ modelo: config.llm.model, digest: config.llm.digest ?? "não registrado" }),
    h5a,
    h5b: null,
    h5c: null,
    h5d: null,
  };

  let llmUp = false;
  if (withLlm) llmUp = await llmResponds(config.llm.apiUrl);

  console.log("H5b/H5c/H5d: subindo o ambiente do harness...");
  const env = await startHarnessEnv({ backendEnv: { AI_API_URL: "" } });
  try {
    const scenarios = withLlm && llmUp ? [...H5B_SCENARIOS, ...H5D_EXTRA_SCENARIOS] : H5B_SCENARIOS;
    const generated = await generateTraces(env, set, scenarios, seed);
    console.log("H5b: 200 GETs /insight por trace...");
    result.h5b = await measureH5b(
      env,
      generated.filter((g) => H5B_SCENARIOS.includes(g.scenario)),
    );
    console.log("H5c: proxy contador com stub...");
    result.h5c = await measureH5c(env);
    if (withLlm && llmUp) {
      console.log("H5d: proxy contador com o LLM...");
      result.h5d = await measureH5d(env, config, generated);
    } else {
      result.h5d = {
        skippedReason: "H5d não executada (LLM indisponível)",
        openings: 0,
        p50Ms: 0,
        p95Ms: 0,
        timeouts: 0,
        fallbacks: {},
        llmCalls: 0,
        warmupMs: 0,
      };
    }
  } finally {
    await env.close();
  }

  const json = resultPath(configId, set, "latency");
  const md = outputPath(configId, set, "latency");
  ensureParentDir(json);
  ensureParentDir(md);
  writeFileSync(json, JSON.stringify(result, null, 2) + "\n", "utf8");
  writeFileSync(md, buildMarkdown(result, guard.headerLine, config) + "\n", "utf8");
  console.log(`gravado: ${json}\n         ${md}`);
  return 0;
}

if (isMain(import.meta.url)) {
  main(process.argv.slice(2)).then(
    (code) => process.exit(code),
    (error) => {
      console.error(error instanceof Error ? error.message : error);
      process.exit(1);
    },
  );
}
