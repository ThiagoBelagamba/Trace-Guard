/**
 * Contrato dos cenários D5-S (plano 2026-11-12-experiment-5-copilot, B.3.3).
 * Gerador, runner e oráculo usam estes tipos; os parâmetros sorteados de cada
 * instância ficam em `params`.
 */

export type ScenarioId =
  | "S01" | "S02" | "S03" | "S04" | "S05" | "S06" | "S07"
  | "S08" | "S09" | "S10" | "S11" | "S12" | "S13" | "S14";

export type FixtureCall = { kind: "ok" } | { kind: "slow"; ms: number } | { kind: "error" };

export interface ScenarioParamsMap {
  /** 1 requisição de bot (python-requests, Accept: *\/*, sem Accept-Language). */
  S01: { ip: string; productId: number };
  /** Navegador sem idioma; ids distintos em sequência; avaliada a 21ª requisição. */
  S02: { ip: string; productIds: number[] };
  /** Navegador sem idioma, mesmo id, `count` requisições; avaliada a 61ª. */
  S03: { ip: string; productId: number; count: number };
  /** Receita de S01 com RASP_MODE=monitor. */
  S04: { ip: string; productId: number };
  /** UA python-requests com Accept e Accept-Language; RASP_BLOCK_THRESHOLD=threshold. */
  S05: { ip: string; productId: number; threshold: number };
  /** `background` traces /ok; depois 1 trace com 1 erro de rede. */
  S06: { background: number };
  /** `background` traces /ok; depois 1 trace com `errors` erros de rede. */
  S07: { background: number; errors: number };
  /** `background` traces /ok; depois 1 trace com `errors` erros em < 60 s. */
  S08: { background: number; errors: number };
  /** S08 e, `gapSeconds` depois, outra rajada de `errors2` erros em outro trace, sem reset. */
  S09: { background: number; errors: number; gapSeconds: number; errors2: number };
  /** 1 trace com /slow?ms=ms. */
  S10: { ms: number };
  /** Ingestão direta de 1 evento warn. */
  S11: { durationMs: number; message: string };
  /** 1 trace com chamadas /ok ou /slow abaixo de 500 ms. */
  S12: { calls: FixtureCall[] };
  /** Cada IP faz 1 requisição da receita de S01; avaliado o último. */
  S13: { ips: string[]; productId: number };
  /** traceId W3C válido que não existe. */
  S14: { traceId: string };
}

export type ScenarioRun = {
  [K in ScenarioId]: {
    /** Identificador único da instância, como "dev-S02-03". */
    id: string;
    scenario: K;
    seed: string;
    params: ScenarioParamsMap[K];
    /** Total de requisições/traces gerados pela instância. */
    requests: number;
    /** Índice (base 0) da requisição avaliada quando `requests > 1`. */
    evaluatedRequestIndex?: number;
  };
}[ScenarioId];

/** Variáveis de ambiente da demo-api exigidas pela instância (S04, S05). */
export function demoApiEnvFor(run: ScenarioRun): Record<string, string> {
  if (run.scenario === "S04") return { RASP_MODE: "monitor" };
  if (run.scenario === "S05") return { RASP_BLOCK_THRESHOLD: String(run.params.threshold) };
  return {};
}
