/**
 * pnpm demo:alertas — "Incidente em produção"
 *
 * O serviço api-pedidos (instrumentado com o SDK) perde o gateway de pagamentos: cada pedido
 * tenta 3 vezes e falha. Uma ferramenta ingênua mandaria uma notificação por erro; o TraceGuard
 * dispara poucas notificações acionáveis e suprime o resto pelo cooldown.
 * Requer: pnpm dev (backend).
 */
import http from "node:http";
import type { AddressInfo } from "node:net";
import { getContext, init, shutdown, withTraceAsync } from "../../packages/sdk/src/index.ts";
import type { AlertFired, AlertRule } from "../../packages/shared/src/index.ts";
import { preflight, waitFor, waitForTrace } from "./lib/api.ts";
import { runDemo, sleep, type DemoContext } from "./lib/run.ts";
import { incidentAlerts, incidentCounts, rulesPossiblyInCooldown } from "./logic/alertas.ts";

const SERVICE = "api-pedidos";
const RETRIES = 3;
const BURST_1 = 20;
const BURST_2 = 10;
const PAUSE_S = 15;

/** Executa `fn` com console.log/warn silenciados (mensagens de bootstrap do SDK). */
async function quietly<T>(fn: () => T | Promise<T>): Promise<T> {
  const { log, warn } = console;
  console.log = () => {};
  console.warn = () => {};
  try {
    return await fn();
  } finally {
    console.log = log;
    console.warn = warn;
  }
}

async function closedPort(): Promise<number> {
  const server = http.createServer();
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  await new Promise<void>((resolve) => server.close(() => resolve()));
  return port;
}

/**
 * Chamada de saída via node:http, que o SDK intercepta e registra (erro de conexão = evento error).
 * O http.get interceptado aceita só (options, callback), então a URL vai como objeto.
 */
function charge(url: string): Promise<boolean> {
  const target = new URL(url);
  return new Promise((resolve) => {
    const options = { hostname: target.hostname, port: target.port, path: `${target.pathname}${target.search}`, timeout: 2000 };
    const req = http.get(options, (res) => {
      res.resume();
      res.on("end", () => resolve((res.statusCode ?? 500) < 500));
    });
    req.on("timeout", () => req.destroy(new Error("timeout")));
    req.on("error", () => resolve(false));
  });
}

async function demo({ env, api, narrator, cleanup }: DemoContext): Promise<void> {
  narrator.title(
    "TraceGuard · Alertas — Incidente em produção",
    "O gateway de pagamentos cai e a api-pedidos começa a falhar: quantas notificações chegam?"
  );

  await preflight([{ name: "Backend TraceGuard", url: `${env.apiUrl}/health`, hint: "Suba o backend com: pnpm dev" }]);

  const [{ alerts: recent }, { rules }] = await Promise.all([
    api.get<{ alerts: AlertFired[] }>("/api/v1/alerts?limit=100"),
    api.get<{ rules: AlertRule[] }>("/api/v1/alerts/rules"),
  ]);
  const hot = rulesPossiblyInCooldown(recent, rules, Date.now());
  if (hot.length > 0) {
    narrator.warn(`Regras possivelmente em cooldown: ${hot.join(", ")}.`);
    narrator.info("Os disparos desta execução tendem a sair suprimidos. Para a cena completa, reinicie o backend.");
  }

  const knownIds = new Set(recent.map((a) => a.id));

  await quietly(() =>
    init({
      serviceName: SERVICE,
      endpoint: `${env.apiUrl}/api/v1/ingest`,
      apiKey: env.apiKey,
      flushIntervalMs: 1000,
      rasp: { enabled: false },
    })
  );
  cleanup.add(() => quietly(shutdown));

  const gateway = `http://127.0.0.1:${await closedPort()}/pagamentos/cobrar`;
  let firstTraceId = "";
  let errors = 0;

  async function order(n: number): Promise<void> {
    await withTraceAsync(async () => {
      if (!firstTraceId) firstTraceId = getContext()?.traceId ?? "";
      for (let attempt = 1; attempt <= RETRIES; attempt++) {
        const ok = await charge(`${gateway}?pedido=${n}&tentativa=${attempt}`);
        if (ok) return;
        errors += 1;
      }
    });
  }

  // 1. Primeira onda
  narrator.step(`Gateway de pagamentos fora do ar — ${BURST_1} pedidos, ${RETRIES} tentativas cada`);
  narrator.look("aba Visão Geral/Eventos: os erros de api-pedidos aparecem ao vivo");
  for (let n = 1; n <= BURST_1; n++) {
    await order(n);
    await sleep(150);
  }
  narrator.info(`${errors} erros gerados até aqui (conexão recusada pelo gateway)`);

  // 2. Alertas acionáveis
  narrator.step("Motor de alertas avalia as regras");
  let lastCount = -1;
  const actionable = await waitFor(
    async () => {
      const { alerts } = await api.get<{ alerts: AlertFired[] }>("/api/v1/alerts?limit=50");
      const fresh = incidentAlerts(alerts, rules, knownIds).filter((a) => !a.suppressed);
      const stable = fresh.length > 0 && fresh.length === lastCount;
      lastCount = fresh.length;
      return stable ? fresh : null;
    },
    {
      timeoutMs: hot.length > 0 ? 6_000 : 20_000,
      intervalMs: 1500,
      what: "um alerta acionável",
      hint: hot.length > 0 ? "As regras estavam em cooldown: reinicie o backend e rode de novo." : "Confira os logs do backend (consumidor e motor de alertas).",
    }
  ).catch((error: unknown) => {
    if (hot.length > 0) return [] as AlertFired[];
    throw error;
  });
  if (actionable.length === 0) {
    narrator.warn("Nenhuma notificação nova: as regras estavam em cooldown (tudo foi suprimido).");
  }
  for (const alert of actionable) {
    narrator.ok(`NOTIFICAÇÃO: ${alert.title} (${alert.severity})`);
  }
  narrator.look("aba Alertas → \"Acionáveis\"");

  // 3. Pausa
  narrator.step(`O time é avisado e começa a investigar… (${PAUSE_S} s)`);
  for (let left = PAUSE_S; left > 0; left -= 5) {
    narrator.info(`${left} s`);
    await sleep(Math.min(5, left) * 1000);
  }

  // 4. Segunda onda
  narrator.step(`O problema continua — mais ${BURST_2} pedidos falham`);
  for (let n = BURST_1 + 1; n <= BURST_1 + BURST_2; n++) {
    await order(n);
    await sleep(150);
  }
  narrator.info(`${errors} erros no total`);
  await quietly(shutdown);

  let lastSuppressed = -1;
  const countNow = async () => {
    const { alerts } = await api.get<{ alerts: AlertFired[] }>("/api/v1/alerts?limit=100");
    return incidentCounts(alerts, rules, knownIds);
  };
  const delta = await waitFor(
    async () => {
      const counts = await countNow();
      const stable = counts.suppressed > 0 && counts.suppressed === lastSuppressed;
      lastSuppressed = counts.suppressed;
      return stable ? counts : null;
    },
    { timeoutMs: 10_000, intervalMs: 2000, what: "as novas avaliações de alerta" }
  ).catch(countNow);
  narrator.ok("O cooldown segura as repetições: o mesmo incidente não vira uma enxurrada de notificações");

  // 5. Resumo
  if (firstTraceId) await waitForTrace(api, firstTraceId, { minEvents: RETRIES });
  narrator.summary([
    ["Erros gerados", errors],
    ["Ferramenta ingênua (1 notificação por erro)", errors],
    ["Notificações acionáveis (TraceGuard)", delta.fired],
    ["Disparos suprimidos (ruído filtrado)", delta.suppressed],
    ["Taxa de supressão desta execução", `${delta.suppressionRate}%`],
  ]);
  if (firstTraceId) narrator.traces([{ label: "1º pedido com falha (3 tentativas)", traceId: firstTraceId }]);
  narrator.look("aba Alertas → \"Acionáveis\" × \"Ruído filtrado\"");
}

runDemo(demo);
