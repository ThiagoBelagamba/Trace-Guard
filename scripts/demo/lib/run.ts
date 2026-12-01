import { createApiClient, DemoError, type ApiClient } from "./api.ts";
import { loadDemoEnv, type DemoEnv } from "./env.ts";
import { createNarrator, type Narrator } from "./narrate.ts";

export interface Cleanup {
  add(fn: () => unknown | Promise<unknown>): void;
  run(): Promise<void>;
}

export function createCleanup(): Cleanup {
  const tasks: Array<() => unknown | Promise<unknown>> = [];
  let done = false;
  return {
    add(fn) {
      tasks.push(fn);
    },
    async run() {
      if (done) return;
      done = true;
      for (const fn of tasks.reverse()) {
        try {
          await fn();
        } catch {
          // limpeza é melhor esforço: uma etapa falhando não impede as demais
        }
      }
    },
  };
}

export interface DemoContext {
  env: DemoEnv;
  api: ApiClient;
  narrator: Narrator;
  cleanup: Cleanup;
  args: string[];
}

export const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Encerra com o código pedido. No Windows, `process.exit` imediato logo após um fetch derruba o
 * processo numa asserção da libuv (sockets keep-alive ainda fechando); por isso o código vai em
 * `exitCode` e a saída forçada só acontece depois que os handles terminam de fechar.
 */
function finish(code: number): void {
  process.exitCode = code;
  setTimeout(() => process.exit(code), 250).unref();
}

/** Ponto de entrada comum: contexto, Ctrl+C com limpeza, erros legíveis e código de saída. */
export function runDemo(main: (ctx: DemoContext) => Promise<void>): void {
  const env = loadDemoEnv();
  const narrator = createNarrator();
  const cleanup = createCleanup();
  const ctx: DemoContext = {
    env,
    api: createApiClient(env),
    narrator,
    cleanup,
    args: process.argv.slice(2),
  };

  let interrupted = false;
  process.on("SIGINT", () => {
    if (interrupted) return;
    interrupted = true;
    narrator.fail("Interrompido (Ctrl+C) — limpando…");
    void cleanup.run().finally(() => finish(130));
  });

  main(ctx)
    .then(async () => {
      await cleanup.run();
      finish(0);
    })
    .catch(async (error: unknown) => {
      if (error instanceof DemoError) {
        narrator.fail(error.message);
        if (error.hint) narrator.info(error.hint);
      } else {
        narrator.fail(error instanceof Error ? error.message : String(error));
        if (process.env.DEMO_DEBUG === "1" && error instanceof Error) console.error(error.stack);
      }
      await cleanup.run();
      finish(1);
    });
}
