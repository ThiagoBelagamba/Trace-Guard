/**
 * Isolamento entre instâncias (plano 2026-11-12-experiment-5-copilot, Task B3).
 * As regras de alerta leem janelas de 1 a 5 min no banco e o cooldown fica em memória
 * no backend; sem limpar as tabelas e reiniciar o processo, um alerta de uma instância
 * aparece no trace da seguinte.
 */

export type PgLike = { query(sql: string): Promise<unknown> };

export const RESET_SQL =
  "TRUNCATE telemetry_events, rasp_events, alerts_fired RESTART IDENTITY";

const HEALTH_TIMEOUT_MS = 30_000;
const HEALTH_POLL_MS = 250;

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Sonda `url` a cada 250 ms até responder 200; falha com mensagem clara ao estourar o tempo. */
export async function waitForHealth(
  url: string,
  timeoutMs: number = HEALTH_TIMEOUT_MS,
  fetchImpl: typeof fetch = fetch,
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    try {
      const res = await fetchImpl(url);
      if (res.status === 200) return;
    } catch {
      // backend ainda subindo: tenta de novo
    }
    if (Date.now() >= deadline) {
      throw new Error(`backend não respondeu em ${timeoutMs / 1000} s`);
    }
    await delay(Math.min(HEALTH_POLL_MS, Math.max(deadline - Date.now(), 1)));
  }
}

/**
 * Zera o estado persistido (menos `alert_rules`), reinicia o backend e espera `/health`.
 * `fetchImpl` existe para os testes.
 */
export async function resetEnvironment(opts: {
  pg: PgLike;
  restartBackend: () => Promise<void>;
  healthUrl: string;
  healthTimeoutMs?: number;
  fetchImpl?: typeof fetch;
}): Promise<void> {
  await opts.pg.query(RESET_SQL);
  await opts.restartBackend();
  await waitForHealth(opts.healthUrl, opts.healthTimeoutMs ?? HEALTH_TIMEOUT_MS, opts.fetchImpl);
}
