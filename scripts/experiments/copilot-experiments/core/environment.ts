/**
 * Ambiente isolado do Experimento 5: banco `traceguard_exp5`, vhost `exp5` no RabbitMQ,
 * backend em 3101, demo-api em 4100 e fixture em 4200. Nada aqui toca o banco
 * `traceguard` nem a fila do backend de desenvolvimento.
 */
import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { startFixtureServer, type FixtureServer } from "./fixture-server.js";
import { resetEnvironment, waitForHealth, type PgLike } from "./isolation.js";
import type { RunContext } from "./scenario-runner.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "../../../..");
const require = createRequire(import.meta.url);
const TSX_CLI = require.resolve("tsx/cli");

export const PORTS = { backend: 3101, demoApi: 4100, fixture: 4200, closed: 4299 } as const;
export const EXP_DB = "traceguard_exp5";
export const EXP_VHOST = "exp5";
export const EXP_API_KEY = "exp5-harness-key";

const PG_CONTAINER = process.env.EXP5_PG_CONTAINER ?? "trace-guard-refactored-postgres-1";
const MQ_CONTAINER = process.env.EXP5_MQ_CONTAINER ?? "trace-guard-refactored-rabbitmq-1";
const DATABASE_URL = `postgres://traceguard:traceguard_dev@localhost:5432/${EXP_DB}`;
const RABBITMQ_URL = `amqp://traceguard:traceguard_dev@localhost:5672/${EXP_VHOST}`;

export interface HarnessEnv {
  ctx: RunContext;
  pg: PgLike;
  apiKey: string;
  backendUrl: string;
  restartBackend(extraEnv?: Record<string, string>): Promise<void>;
  /** Limpa o banco do experimento, reinicia o backend e espera /health. */
  reset(): Promise<void>;
  close(): Promise<void>;
}

function docker(args: string[], input?: string): string {
  return execFileSync("docker", args, { encoding: "utf8", input, stdio: ["pipe", "pipe", "pipe"] });
}

/** Cria o banco e o vhost do experimento se ainda não existirem (idempotente). */
export function ensureIsolatedInfra(): void {
  const exists = docker([
    "exec", PG_CONTAINER, "psql", "-U", "traceguard", "-d", "traceguard", "-Atc",
    `SELECT 1 FROM pg_database WHERE datname = '${EXP_DB}'`,
  ]).trim();
  if (exists !== "1") {
    docker(["exec", PG_CONTAINER, "psql", "-U", "traceguard", "-d", "traceguard", "-c", `CREATE DATABASE ${EXP_DB}`]);
    const initDir = join(ROOT, "docker/postgres/init");
    for (const file of readdirSync(initDir).filter((f) => f.endsWith(".sql")).sort()) {
      docker(
        ["exec", "-i", PG_CONTAINER, "psql", "-v", "ON_ERROR_STOP=1", "-U", "traceguard", "-d", EXP_DB],
        readFileSync(join(initDir, file), "utf8"),
      );
    }
  }
  // O seed 004 cria um monitor de uptime para :4000/health, que não existe no experimento;
  // ele dispararia `uptime_down` de forma intermitente e contaminaria as contagens de alertas.
  docker(["exec", PG_CONTAINER, "psql", "-U", "traceguard", "-d", EXP_DB, "-c", "UPDATE uptime_monitors SET enabled = false"]);
  const vhosts = docker(["exec", MQ_CONTAINER, "rabbitmqctl", "-q", "list_vhosts"]);
  if (!vhosts.split(/\r?\n/).some((l) => l.trim() === EXP_VHOST)) {
    docker(["exec", MQ_CONTAINER, "rabbitmqctl", "add_vhost", EXP_VHOST]);
    docker(["exec", MQ_CONTAINER, "rabbitmqctl", "set_permissions", "-p", EXP_VHOST, "traceguard", ".*", ".*", ".*"]);
  }
}

async function createPg(): Promise<PgLike & { end(): Promise<void> }> {
  const backendRequire = createRequire(join(ROOT, "apps/backend/package.json"));
  const { Pool } = backendRequire("pg") as typeof import("pg");
  const pool = new Pool({ connectionString: DATABASE_URL, max: 2 });
  return { query: (sql: string) => pool.query(sql), end: () => pool.end() };
}

function spawnTs(entry: string, env: Record<string, string>, label: string): ChildProcess {
  const child = spawn(process.execPath, [TSX_CLI, join(ROOT, entry)], {
    cwd: ROOT,
    env: { ...process.env, REDIS_URL: "", ...env },
    stdio: ["ignore", "pipe", "pipe"],
  });
  const tail: string[] = [];
  const keep = (chunk: Buffer) => {
    tail.push(chunk.toString());
    if (tail.length > 40) tail.shift();
  };
  child.stdout?.on("data", keep);
  child.stderr?.on("data", keep);
  child.on("exit", (code) => {
    if (code && code !== 0 && !stopping.has(child)) {
      console.error(`[${label}] saiu com código ${code}:\n${tail.join("").slice(-2000)}`);
    }
  });
  return child;
}

const stopping = new WeakSet<ChildProcess>();

async function stop(child: ChildProcess | null): Promise<void> {
  if (!child || child.exitCode !== null) return;
  stopping.add(child);
  await new Promise<void>((done) => {
    child.once("exit", () => done());
    child.kill();
    setTimeout(done, 5000);
  });
}

export async function startHarnessEnv(opts?: { backendEnv?: Record<string, string> }): Promise<HarnessEnv> {
  ensureIsolatedInfra();
  const pg = await createPg();
  const fixture: FixtureServer = await startFixtureServer(PORTS.fixture);
  const backendUrl = `http://127.0.0.1:${PORTS.backend}`;
  const demoApiUrl = `http://127.0.0.1:${PORTS.demoApi}`;
  let backend: ChildProcess | null = null;
  let demoApi: ChildProcess | null = null;
  let backendEnv = { ...(opts?.backendEnv ?? {}) };

  async function restartBackend(extraEnv?: Record<string, string>): Promise<void> {
    if (extraEnv) backendEnv = { ...extraEnv };
    await stop(backend);
    backend = spawnTs("apps/backend/src/index.ts", {
      PORT: String(PORTS.backend),
      DATABASE_URL,
      RABBITMQ_URL,
      API_KEY: EXP_API_KEY,
      AI_API_URL: "",
      ...backendEnv,
    }, "backend");
    await waitForHealth(`${backendUrl}/health`, 30_000);
  }

  async function restartDemoApi(env: Record<string, string>): Promise<void> {
    await stop(demoApi);
    demoApi = spawnTs("apps/demo-api/src/index.ts", {
      PORT: String(PORTS.demoApi),
      TRACEGUARD_ENDPOINT: `${backendUrl}/api/v1/ingest`,
      TRACEGUARD_API_KEY: EXP_API_KEY,
      RASP_MODE: "block",
      RASP_BLOCK_THRESHOLD: "",
      ...env,
    }, "demo-api");
    await waitForHealth(`${demoApiUrl}/health`, 30_000);
  }

  await restartBackend();

  const ctx: RunContext = {
    backendUrl,
    demoApiUrl,
    fixtureUrl: `http://127.0.0.1:${PORTS.fixture}`,
    closedPortUrl: `http://127.0.0.1:${PORTS.closed}/unreachable`,
    ingestUrl: `${backendUrl}/api/v1/ingest`,
    apiKey: EXP_API_KEY,
    restartDemoApi,
    sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
  };

  return {
    ctx,
    pg,
    apiKey: EXP_API_KEY,
    backendUrl,
    restartBackend,
    reset: () =>
      resetEnvironment({ pg, restartBackend: () => restartBackend(), healthUrl: `${backendUrl}/health` }),
    async close() {
      await stop(demoApi);
      await stop(backend);
      await fixture.close();
      await pg.end();
    },
  };
}
