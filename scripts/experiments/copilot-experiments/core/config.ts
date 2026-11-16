/**
 * Configuração do Experimento 5 (docs/tcc/experimento-5-registro/configuracoes/<id>.json),
 * caminhos de saída e a verificação de pré-registro compartilhada pelos scripts de entrada.
 */
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import type { TraceDetail, TraceInsight } from "../../../../packages/shared/src/index.ts";
import { assertCleanForTest } from "./registry.ts";
import type { ScenarioId } from "./scenario-types.ts";

const HERE = path.dirname(fileURLToPath(import.meta.url));

/** Raiz do repositório (core → copilot-experiments → experiments → scripts → raiz). */
export const REPO_ROOT = path.resolve(HERE, "..", "..", "..", "..");
export const EXPERIMENT_DIR = path.join(REPO_ROOT, "scripts", "experiments", "copilot-experiments");
export const REGISTRY_DIR = path.join(REPO_ROOT, "docs", "tcc", "experimento-5-registro");

export type DataSet = "dev" | "test";

export const ADVERSARIAL_PATH = path.join(EXPERIMENT_DIR, "data", "adversarial.json");

export function scenariosPath(set: DataSet): string {
  return path.join(EXPERIMENT_DIR, "data", `scenarios.${set}.json`);
}

const configSchema = z.object({
  id: z.string().regex(/^E5-C\d{2,}$/, 'deve ter o formato "E5-Cnn"'),
  titulo: z.string().optional(),
  status: z.string().optional(),
  criterion: z.literal("copiloto-v1", {
    errorMap: () => ({ message: 'campo obrigatório; o único valor aceito é "copiloto-v1"' }),
  }),
  productCommit: z.string().min(1, "não pode ser vazio"),
  llm: z.object({
    apiUrl: z.string().min(1, "não pode ser vazio"),
    model: z.string().min(1, "não pode ser vazio"),
    digest: z.string().optional(),
    /** Timeout por chamada ao LLM; o padrão do produto (10 s) é curto para um modelo local em CPU. */
    timeoutMs: z.number().int().positive().optional(),
  }),
  seeds: z.object({
    dev: z.string().min(1, "não pode ser vazio"),
    test: z.string().min(1).optional(),
  }),
  /** Tamanho da rodada adversarial por conjunto (padrão: 1 e 3 repetições; 13 e 30 traces limpos). */
  adversarial: z
    .object({
      repetitions: z.object({ dev: z.number().int().positive(), test: z.number().int().positive() }).partial().optional(),
      cleanSample: z.object({ dev: z.number().int().positive(), test: z.number().int().positive() }).partial().optional(),
    })
    .optional(),
  perScenario: z.object({
    dev: z.number().int().positive(),
    test: z.number().int().positive(),
  }),
});

export type CopilotConfig = z.infer<typeof configSchema>;

export function configPath(id: string, dir: string = path.join(REGISTRY_DIR, "configuracoes")): string {
  return path.join(dir, `${id}.json`);
}

/** Lê e valida a configuração. `dir` existe para os testes. */
export function loadConfig(id: string, dir?: string): CopilotConfig {
  const file = configPath(id, dir);
  if (!existsSync(file)) {
    throw new Error(`configuração ${id} não encontrada em ${file}`);
  }
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(file, "utf8"));
  } catch (error) {
    throw new Error(`configuração ${id}: JSON inválido (${(error as Error).message})`);
  }
  const parsed = configSchema.safeParse(raw);
  if (!parsed.success) {
    const problems = parsed.error.issues
      .map((issue) => `${issue.path.join(".") || "(raiz)"}: ${issue.message}`)
      .join("; ");
    throw new Error(`configuração ${id} inválida: ${problems}`);
  }
  if (parsed.data.id !== id) {
    throw new Error(`configuração ${id} inválida: o campo id é "${parsed.data.id}"`);
  }
  return parsed.data;
}

export type ResultKind = "adversarial" | "latency" | "blind" | "traces";

/** resultados/E5-Cnn--<set>[.<kind>].json */
export function resultPath(id: string, set: DataSet, kind?: ResultKind, dir: string = REGISTRY_DIR): string {
  return path.join(dir, "resultados", `${id}--${set}${kind ? `.${kind}` : ""}.json`);
}

/** saidas/E5-Cnn--<set>[-<kind>].md */
export function outputPath(id: string, set: DataSet, kind?: ResultKind, dir: string = REGISTRY_DIR): string {
  return path.join(dir, "saidas", `${id}--${set}${kind ? `-${kind}` : ""}.md`);
}

export function ensureParentDir(file: string): void {
  mkdirSync(path.dirname(file), { recursive: true });
}

export function parseSet(value: string | undefined): DataSet {
  if (value === "dev" || value === "test") return value;
  throw new Error(`--set deve ser "dev" ou "test" (recebido: ${value ?? "ausente"})`);
}

export function requireFlag(value: string | undefined, name: string): string {
  if (!value) throw new Error(`argumento obrigatório ausente: ${name}`);
  return value;
}

export interface Preflight {
  /** Hash do commit de pré-registro (só no `test`). */
  hash?: string;
  /** Linha para o cabeçalho da saída. */
  headerLine: string;
}

/**
 * No `test`, recusa rodar com mudança não commitada na configuração, em scenarios.test.json
 * ou em adversarial.json e devolve o hash. No `dev`, só marca a execução como exploratória.
 */
export function preflight(id: string, set: DataSet): Preflight {
  if (set === "dev") {
    return { headerLine: "execução exploratória (sem veredito)" };
  }
  const rel = (file: string) => path.relative(REPO_ROOT, file).split(path.sep).join("/");
  const hash = assertCleanForTest(
    [rel(configPath(id)), rel(scenariosPath("test")), rel(ADVERSARIAL_PATH)],
    REPO_ROOT,
  );
  return { hash, headerLine: `pré-registro: ${hash}` };
}

/** Uma linha por trace avaliado, gravada por copilot-eval.ts em `.traces.json`. */
export interface TraceRecord {
  id: string;
  scenario: ScenarioId;
  detail: TraceDetail;
  http: TraceInsight | { status: number };
  mcp: TraceInsight | { isError: true };
}

export function isInsight(value: unknown): value is TraceInsight {
  return typeof value === "object" && value !== null && "verdict" in value;
}

export function loadTraces(id: string, set: DataSet): TraceRecord[] {
  const file = resultPath(id, set, "traces");
  if (!existsSync(file)) {
    throw new Error(`traces não encontrados: ${file} (rode antes: pnpm experiment:copilot --config ${id} --set ${set})`);
  }
  return JSON.parse(readFileSync(file, "utf8")) as TraceRecord[];
}

/** Detecta execução direta como script (mesmo padrão de core/actors.ts). */
export function isMain(metaUrl: string): boolean {
  const entry = process.argv[1];
  if (!entry) return false;
  return path.resolve(entry) === path.resolve(fileURLToPath(metaUrl));
}
