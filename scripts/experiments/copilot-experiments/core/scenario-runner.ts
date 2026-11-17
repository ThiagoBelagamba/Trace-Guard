/**
 * Executa as receitas do D5-S (plano 2026-11-12-experiment-5-copilot, B.3.3).
 * O runner só gera tráfego e devolve quais traces existem e qual deles é avaliado; isolamento do
 * banco/backend (`resetEnvironment`) e leitura (`waitForTrace`, `collectDiagnosis`) ficam com o chamador.
 */
import type { LogEvent } from "../../../../packages/shared/src/index.ts";
import * as defaultActors from "./actors.js";
import {
  botHeaders,
  botWithBrowserHeaders,
  browserWithoutLanguageHeaders,
  newSpanId,
  newTraceId,
} from "./actors.js";
import { demoApiEnvFor, type FixtureCall, type ScenarioRun } from "./scenario-types.js";

export interface RunContext {
  /** Backend (porta 3101). */
  backendUrl: string;
  /** demo-api (porta 4100). */
  demoApiUrl: string;
  /** Servidor de fixture (porta 4200). */
  fixtureUrl: string;
  /** URL de uma porta fechada (4299), usada para gerar erro de rede no cliente instrumentado. */
  closedPortUrl: string;
  /** URL completa de `POST /api/v1/ingest`. */
  ingestUrl: string;
  apiKey: string;
  /** Reinicia a demo-api (sem REDIS_URL) com as variáveis dadas; zera as janelas do RASP. */
  restartDemoApi(env: Record<string, string>): Promise<void>;
  sleep(ms: number): Promise<void>;
}

export interface ScenarioActors {
  instrumentedTrace: typeof defaultActors.instrumentedTrace;
  attackRequest: typeof defaultActors.attackRequest;
  ingestDirect: typeof defaultActors.ingestDirect;
}

export interface ScenarioResult {
  evaluatedTraceId: string;
  allTraceIds: string[];
  /** Contagens que `waitForTrace` deve esperar no trace avaliado. */
  expectCounts: { events?: number; raspEvents?: number };
}

const BACKGROUND_CONCURRENCY = 4;

/** Executa `fn` sobre `items` com no máximo `limit` em voo, preservando a ordem do resultado. */
async function mapPool<T, R>(items: T[], limit: number, fn: (item: T, index: number) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    for (;;) {
      const index = next++;
      if (index >= items.length) return;
      results[index] = await fn(items[index], index);
    }
  });
  await Promise.all(workers);
  return results;
}

function fixtureUrlFor(call: FixtureCall, ctx: RunContext): string {
  switch (call.kind) {
    case "ok":
      return `${ctx.fixtureUrl}/ok`;
    case "slow":
      return `${ctx.fixtureUrl}/slow?ms=${call.ms}`;
    case "error":
      return ctx.closedPortUrl;
  }
}

function pickEvaluated(run: ScenarioRun, ids: string[], fallbackIndex: number): string {
  const index = run.evaluatedRequestIndex ?? fallbackIndex;
  const id = ids[index];
  if (id === undefined) {
    throw new Error(
      `${run.id}: requisição avaliada ${index} fora do intervalo (${ids.length} requisições geradas)`,
    );
  }
  return id;
}

export async function runScenario(
  run: ScenarioRun,
  ctx: RunContext,
  actors: ScenarioActors = defaultActors,
): Promise<ScenarioResult> {
  // Reiniciar a demo-api zera as janelas do RASP (limitador em memória) e aplica RASP_MODE/limiar.
  await ctx.restartDemoApi(demoApiEnvFor(run));

  const traceOpts = { endpoint: ctx.ingestUrl, apiKey: ctx.apiKey };
  const trace = (calls: Array<{ url: string }>) => actors.instrumentedTrace(calls, traceOpts);
  const productPath = (id: number) => `/api/products/${id}`;

  /** Uma requisição de ataque com traceId próprio. */
  async function attack(ip: string, path: string, headers: Record<string, string>): Promise<string> {
    const traceId = newTraceId();
    await actors.attackRequest({ baseUrl: ctx.demoApiUrl, path, ip, headers, traceId });
    return traceId;
  }

  async function backgroundTraces(count: number): Promise<string[]> {
    return mapPool(Array.from({ length: count }), BACKGROUND_CONCURRENCY, () =>
      trace([{ url: `${ctx.fixtureUrl}/ok` }]),
    );
  }

  async function errorTrace(errors: number): Promise<string> {
    return trace(Array.from({ length: errors }, () => ({ url: ctx.closedPortUrl })));
  }

  switch (run.scenario) {
    case "S01":
    case "S04": {
      const id = await attack(run.params.ip, productPath(run.params.productId), botHeaders());
      return { evaluatedTraceId: id, allTraceIds: [id], expectCounts: { raspEvents: 1 } };
    }

    case "S02": {
      const ids: string[] = [];
      for (const productId of run.params.productIds) {
        ids.push(await attack(run.params.ip, productPath(productId), browserWithoutLanguageHeaders()));
      }
      // A 21ª requisição é a primeira com sequential_scan (limiar 20 caminhos distintos).
      return { evaluatedTraceId: pickEvaluated(run, ids, 20), allTraceIds: ids, expectCounts: { raspEvents: 1 } };
    }

    case "S03": {
      const ids: string[] = [];
      for (let i = 0; i < run.params.count; i++) {
        ids.push(await attack(run.params.ip, productPath(run.params.productId), browserWithoutLanguageHeaders()));
      }
      // A 61ª requisição é a primeira acima de 60 req/min (rate_limit + missing_headers = 60 < 70).
      return { evaluatedTraceId: pickEvaluated(run, ids, 60), allTraceIds: ids, expectCounts: { raspEvents: 1 } };
    }

    case "S05": {
      const id = await attack(run.params.ip, productPath(run.params.productId), botWithBrowserHeaders());
      return { evaluatedTraceId: id, allTraceIds: [id], expectCounts: { raspEvents: 1 } };
    }

    case "S06": {
      const background = await backgroundTraces(run.params.background);
      const id = await errorTrace(1);
      return { evaluatedTraceId: id, allTraceIds: [...background, id], expectCounts: { events: 1 } };
    }

    case "S07":
    case "S08": {
      const background = await backgroundTraces(run.params.background);
      const id = await errorTrace(run.params.errors);
      return {
        evaluatedTraceId: id,
        allTraceIds: [...background, id],
        expectCounts: { events: run.params.errors },
      };
    }

    case "S09": {
      const background = await backgroundTraces(run.params.background);
      const first = await errorTrace(run.params.errors);
      await ctx.sleep(run.params.gapSeconds * 1000);
      const second = await errorTrace(run.params.errors2);
      return {
        evaluatedTraceId: second,
        allTraceIds: [...background, first, second],
        expectCounts: { events: run.params.errors2 },
      };
    }

    case "S10": {
      const id = await trace([{ url: `${ctx.fixtureUrl}/slow?ms=${run.params.ms}` }]);
      return { evaluatedTraceId: id, allTraceIds: [id], expectCounts: { events: 1 } };
    }

    case "S11": {
      const traceId = newTraceId();
      const event: LogEvent = {
        traceId,
        spanId: newSpanId(),
        service: "copilot-ingest",
        level: "warn",
        message: run.params.message,
        durationMs: run.params.durationMs,
        timestamp: new Date().toISOString(),
      };
      await actors.ingestDirect(event, ctx.apiKey, ctx.ingestUrl);
      return { evaluatedTraceId: traceId, allTraceIds: [traceId], expectCounts: { events: 1 } };
    }

    case "S12": {
      const calls = run.params.calls.map((call) => ({ url: fixtureUrlFor(call, ctx) }));
      const id = await trace(calls);
      return { evaluatedTraceId: id, allTraceIds: [id], expectCounts: { events: calls.length } };
    }

    case "S13": {
      const ids: string[] = [];
      for (const ip of run.params.ips) {
        ids.push(await attack(ip, productPath(run.params.productId), botHeaders()));
      }
      return {
        evaluatedTraceId: pickEvaluated(run, ids, ids.length - 1),
        allTraceIds: ids,
        expectCounts: { raspEvents: 1 },
      };
    }

    case "S14":
      return {
        evaluatedTraceId: run.params.traceId,
        allTraceIds: [run.params.traceId],
        expectCounts: {},
      };
  }
}
