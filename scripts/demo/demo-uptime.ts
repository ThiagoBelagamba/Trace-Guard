/**
 * pnpm demo:uptime — "A API do parceiro caiu"
 *
 * Sobe um serviço local (api-parceiro), cadastra um monitor para ele, derruba o serviço de
 * verdade (conexões recusadas), espera o TraceGuard detectar e alertar, e então o serviço
 * volta ao ar. No fim o monitor fica pausado e nada continua rodando.
 * Leva ~1 min por causa do ciclo de checagem do backend (15 s): rode em um terminal à parte.
 * Requer: pnpm dev (backend).
 */
import http from "node:http";
import type { AlertFired, UptimeCheck, UptimeMonitor } from "../../packages/shared/src/index.ts";
import { DemoError, preflight, waitFor } from "./lib/api.ts";
import { formatElapsed } from "./lib/narrate.ts";
import { runDemo, type DemoContext } from "./lib/run.ts";
import {
  DEMO_MONITOR_NAME,
  DEMO_UPTIME_PORT,
  findUptimeAlert,
  latestCheckedAt,
  monitorUrl,
  newChecksSince,
  planMonitor,
} from "./logic/uptime.ts";

function startServer(port: number): Promise<http.Server> {
  const server = http.createServer((req, res) => {
    if (req.url?.startsWith("/health")) {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ status: "ok", service: DEMO_MONITOR_NAME }));
      return;
    }
    res.writeHead(404).end();
  });
  return new Promise((resolve, reject) => {
    server.once("error", (error: NodeJS.ErrnoException) =>
      reject(
        error.code === "EADDRINUSE"
          ? new DemoError(`A porta ${port} já está em uso`, "Feche o processo que a usa ou defina DEMO_UPTIME_PORT=<outra porta>.")
          : error
      )
    );
    server.listen(port, () => resolve(server));
  });
}

function stopServer(server: http.Server): Promise<void> {
  return new Promise((resolve) => {
    server.close(() => resolve());
    server.closeAllConnections();
  });
}

async function demo({ env, api, narrator, cleanup }: DemoContext): Promise<void> {
  narrator.title(
    "TraceGuard · Uptime — A API do parceiro caiu",
    "Queda real, detecção, alerta e recuperação — em cerca de 1 minuto"
  );

  await preflight([{ name: "Backend TraceGuard", url: `${env.apiUrl}/health`, hint: "Suba o backend com: pnpm dev" }]);

  const port = Number(process.env.DEMO_UPTIME_PORT) || DEMO_UPTIME_PORT;
  const url = monitorUrl(env.uptimeHost, port);
  const unreachableHint =
    `O backend não alcançou ${url}. Se ele roda no Docker, use DEMO_UPTIME_HOST=host.docker.internal.`;
  const started = Date.now();
  const timeline: Array<[string, string]> = [];
  const mark = (label: string) => timeline.push([label, formatElapsed(Date.now() - started)]);

  // 1. Serviço no ar
  narrator.step(`Subindo a ${DEMO_MONITOR_NAME} em ${url}`);
  let server: http.Server | null = await startServer(port);
  cleanup.add(() => server && stopServer(server));
  narrator.ok("Serviço respondendo 200 em /health");

  // 2. Monitor
  narrator.step("Cadastrando o monitor no TraceGuard (checagem a cada 10 s)");
  const { monitors } = await api.get<{ monitors: UptimeMonitor[] }>("/api/v1/uptime/monitors");
  const plan = planMonitor(monitors, DEMO_MONITOR_NAME, url);
  for (const id of plan.deleteIds) await api.del(`/api/v1/uptime/monitors/${id}`);
  let monitor: UptimeMonitor;
  if (plan.action === "reuse") {
    ({ monitor } = await api.patch<{ monitor: UptimeMonitor }>(`/api/v1/uptime/monitors/${plan.id}`, plan.patch));
    narrator.info("Monitor já existia: reativado (o id se mantém, então a linha do dashboard continua válida)");
  } else {
    ({ monitor } = await api.post<{ monitor: UptimeMonitor }>("/api/v1/uptime/monitors", {
      name: DEMO_MONITOR_NAME,
      url,
      intervalSec: 10,
      timeoutMs: 3000,
      expectedStatus: 200,
    }));
    narrator.warn("Monitor recém-criado: o dashboard só lista monitores ao abrir a página. Se ele não aparecer na aba Uptime, recarregue (F5).");
  }
  cleanup.add(() => api.patch(`/api/v1/uptime/monitors/${monitor.id}`, { enabled: false }));
  narrator.look("aba Uptime: monitor api-parceiro");

  // Todas as âncoras de tempo vêm do servidor (checkedAt gravado pelo PostgreSQL): comparar com o
  // relógio do host falharia se o relógio do Docker/WSL2 estiver defasado. A base é a checagem mais
  // recente que já existia (o monitor é reaproveitado entre execuções e tem histórico).
  const checksOf = async () => {
    const { checks } = await api.get<{ checks: UptimeCheck[] }>(
      `/api/v1/uptime/checks?monitorId=${monitor.id}&limit=20`
    );
    return checks;
  };
  const baseline = latestCheckedAt(await checksOf(), monitor.createdAt);
  const checks = async (sinceIso: string = baseline) => newChecksSince(await checksOf(), monitor.id, sinceIso);
  const knownAlertIds = new Set(
    (await api.get<{ alerts: AlertFired[] }>("/api/v1/alerts?limit=100")).alerts.map((a) => a.id)
  );
  const waitOpts = (what: string) => ({
    timeoutMs: 40_000,
    intervalMs: 2000,
    what,
    hint: unreachableHint,
  });

  narrator.info("Aguardando a próxima checagem do backend (ciclo de 15 s)…");
  const firstUp = await waitFor(async () => (await checks()).find((c) => c.status === "up"), waitOpts("a 1ª checagem up"));
  mark("1ª checagem up");
  narrator.ok(`UP · ${firstUp.latencyMs ?? "?"} ms · HTTP ${firstUp.statusCode ?? "?"}`);

  // 3. Queda
  narrator.step("Derrubando o serviço (queda real: conexões recusadas)");
  await stopServer(server);
  server = null;
  const downSince = latestCheckedAt(await checks(), baseline);
  mark("serviço derrubado");
  narrator.info("Aguardando o backend perceber… (o alerta exige 2 falhas seguidas)");

  let downsShown = 0;
  const downs = await waitFor(
    async () => {
      const downs = (await checks(downSince)).filter((c) => c.status === "down");
      for (; downsShown < downs.length && downsShown < 2; downsShown++) {
        const d = downs[downsShown]!;
        narrator.warn(`DOWN ${downsShown + 1}/2 · ${d.errorMessage ?? "sem resposta"}`);
        if (downsShown === 0) mark("1ª checagem down");
      }
      return downs.length >= 2 ? downs : null;
    },
    { ...waitOpts("2 checagens down"), timeoutMs: 50_000, hint: "O backend parou de checar? Confira os logs do job de uptime." }
  );

  const alert = await waitFor(
    async () => {
      const { alerts } = await api.get<{ alerts: AlertFired[] }>("/api/v1/alerts?limit=100");
      return findUptimeAlert(alerts, monitor.id, knownAlertIds);
    },
    { timeoutMs: 15_000, intervalMs: 1500, what: "o alerta de indisponibilidade" }
  ).catch(() => null);
  if (alert && !alert.suppressed) {
    mark("alerta disparado");
    narrator.ok(`ALERTA: ${alert.title} (${alert.severity})`);
    narrator.look("aba Alertas: a notificação acionável chegou");
  } else {
    mark("alerta em cooldown");
    narrator.warn("Sem notificação nova: o alerta deste monitor disparou há menos de 15 min e está em cooldown.");
    narrator.info("Para a cena completa, reinicie o backend antes de apresentar.");
  }

  // 4. Recuperação
  narrator.step("O parceiro corrige o problema: serviço de volta ao ar");
  server = await startServer(port);
  const backSince = latestCheckedAt(downs, downSince);
  narrator.info("Aguardando a checagem de recuperação…");
  const recovered = await waitFor(
    async () => (await checks(backSince)).find((c) => c.status === "up"),
    waitOpts("a checagem de recuperação")
  );
  mark("recuperado (up)");
  narrator.ok(`UP novamente · ${recovered.latencyMs ?? "?"} ms`);

  // 5. Encerramento
  await api.patch(`/api/v1/uptime/monitors/${monitor.id}`, { enabled: false });
  await stopServer(server);
  server = null;
  narrator.info("Monitor pausado e serviço encerrado: nada fica rodando.");

  narrator.summary(timeline.map(([label, at]) => [label, at] as [string, string]));
  narrator.look("aba Uptime: a linha do tempo up → down → up do api-parceiro");
}

runDemo(demo);
