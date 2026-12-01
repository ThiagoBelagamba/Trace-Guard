/**
 * pnpm demo:apm — "Checkout da loja"
 *
 * Três microsserviços instrumentados (loja-web, estoque, pagamentos) atendem compras que
 * atravessam serviços: o trace distribuído liga tudo pelo traceparent W3C. Algumas compras
 * normais, uma lenta (gateway bancário demorando) e uma com falha (gateway fora do ar).
 * Requer: pnpm dev (backend). Funciona sem internet.
 */
import { fork, type ChildProcess } from "node:child_process";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { fileURLToPath } from "node:url";
import { synthesizeTraceInsight } from "../../apps/backend/src/traces/insight.ts";
import { DemoError, preflight, waitForTrace } from "./lib/api.ts";
import { REPO_ROOT } from "./lib/env.ts";
import { runDemo, sleep, type DemoContext } from "./lib/run.ts";
import { newTraceCtx, rawRequest } from "./lib/traffic.ts";
import { checkoutPlan, SLOW_GATEWAY_MS, type CheckoutKind } from "./logic/apm.ts";

const SERVICE_SCRIPT = fileURLToPath(new URL("./services/shop-service.ts", import.meta.url));

const VERDICT_LABELS: Record<string, string> = {
  normal: "normal",
  degraded: "degradado",
  incident: "incidente",
};

async function listen(server: http.Server): Promise<string> {
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

function closeServer(server: http.Server): Promise<void> {
  return new Promise((resolve) => {
    server.close(() => resolve());
    server.closeAllConnections();
  });
}

async function closedPortUrl(): Promise<string> {
  const server = http.createServer();
  const url = await listen(server);
  await closeServer(server);
  return url;
}

interface Service {
  name: string;
  url: string;
  child: ChildProcess;
}

function startService(name: string, downstream: Record<string, string>): Promise<Service> {
  const child = fork(SERVICE_SCRIPT, ["--name", name, "--downstream", JSON.stringify(downstream)], {
    cwd: REPO_ROOT,
    execArgv: ["--import", "tsx"],
    stdio: ["ignore", "ignore", "pipe", "ipc"],
  });
  let stderr = "";
  child.stderr?.on("data", (chunk: Buffer) => (stderr += chunk.toString()));

  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      child.kill();
      reject(new DemoError(`O serviço ${name} não subiu em 20 s`, stderr.trim().split("\n").slice(-3).join(" | ")));
    }, 20_000);
    child.once("exit", (code) => {
      clearTimeout(timer);
      reject(new DemoError(`O serviço ${name} encerrou ao subir (código ${code})`, stderr.trim().split("\n").slice(-3).join(" | ")));
    });
    child.on("message", (message: { type?: string; port?: number }) => {
      if (message?.type !== "ready") return;
      clearTimeout(timer);
      child.removeAllListeners("exit");
      resolve({ name, url: `http://127.0.0.1:${message.port}`, child });
    });
  });
}

/** Pede o encerramento (com flush do SDK) e espera o processo sair; força após 5 s. */
function stopService(service: Service): Promise<void> {
  const { child } = service;
  if (child.exitCode !== null || child.signalCode !== null) return Promise.resolve();
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      child.kill();
      resolve();
    }, 5000);
    child.once("exit", () => {
      clearTimeout(timer);
      resolve();
    });
    if (child.connected) child.send({ type: "shutdown" });
    else child.kill();
  });
}

async function demo({ env, api, narrator, cleanup }: DemoContext): Promise<void> {
  narrator.title(
    "TraceGuard · APM — Checkout da loja",
    "Uma compra atravessa 3 microsserviços: o TraceGuard costura tudo em um trace só"
  );

  await preflight([{ name: "Backend TraceGuard", url: `${env.apiUrl}/health`, hint: "Suba o backend com: pnpm dev" }]);

  // 1. Infraestrutura
  narrator.step("Subindo a loja: loja-web → estoque → depósito · loja-web → pagamentos → gateway bancário");
  const deposito = http.createServer((_req, res) => {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ disponivel: true }));
  });
  const gateway = http.createServer((req, res) => {
    const ms = Number(new URL(req.url ?? "/", "http://x").searchParams.get("ms")) || 0;
    setTimeout(() => {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ autorizado: true }));
    }, ms);
  });
  const depositoUrl = await listen(deposito);
  const gatewayUrl = await listen(gateway);
  cleanup.add(() => closeServer(deposito));
  cleanup.add(() => closeServer(gateway));
  const gatewayFora = await closedPortUrl();

  const services: Service[] = [];
  cleanup.add(() => Promise.all(services.map(stopService)));
  const estoque = await startService("estoque", { deposito: depositoUrl });
  services.push(estoque);
  const pagamentos = await startService("pagamentos", { gateway: gatewayUrl, gatewayFora });
  services.push(pagamentos);
  const lojaWeb = await startService("loja-web", { estoque: estoque.url, pagamentos: pagamentos.url });
  services.push(lojaWeb);
  narrator.ok("3 serviços instrumentados com o SDK TraceGuard + 2 dependências externas simuladas");

  // 2. Compras
  narrator.step("Clientes finalizam compras");
  narrator.look("aba Eventos: as chamadas entre os serviços chegam em tempo real");
  const plan = checkoutPlan(6);
  const highlights: Partial<Record<CheckoutKind, string>> = {};
  const describe: Record<CheckoutKind, string> = {
    normal: "normal",
    lenta: `gateway bancário lento (${SLOW_GATEWAY_MS} ms)`,
    falha: "gateway bancário fora do ar",
  };

  for (const [i, kind] of plan.entries()) {
    if (kind === "lenta") narrator.warn("O gateway bancário começa a responder devagar…");
    if (kind === "falha") narrator.warn("O gateway bancário cai…");
    const ctx = newTraceCtx();
    const started = Date.now();
    const response = await rawRequest(`${lojaWeb.url}/checkout?modo=${kind}`, {
      headers: { Accept: "application/json", traceparent: ctx.traceparent },
    });
    const ms = Date.now() - started;
    highlights[kind] ??= ctx.traceId;
    const line = `Compra ${i + 1} · ${describe[kind].padEnd(32)} → ${response.status} em ${ms} ms`;
    if (response.status === 200) narrator.info(line);
    else narrator.warn(line);
    await sleep(kind === "normal" ? 350 : 600);
  }

  // 3. Flush e leitura dos traces
  narrator.step("Encerrando os serviços (flush da telemetria) e lendo os traces no backend");
  await Promise.all(services.map(stopService));

  const rows: Array<{ label: string; traceId: string }> = [];
  for (const kind of ["normal", "lenta", "falha"] as const) {
    const traceId = highlights[kind];
    if (!traceId) continue;
    const detail = await waitForTrace(api, traceId, { minEvents: 4 });
    const insight = synthesizeTraceInsight(detail);
    const serviceNames = [...new Set(detail.events.map((e) => e.service))].join(", ");
    narrator.ok(
      `Compra ${describe[kind]}: ${detail.events.length} spans em ${serviceNames} · ` +
        `veredito do Motor Causal: ${VERDICT_LABELS[insight.verdict] ?? insight.verdict}`
    );
    rows.push({ label: `Compra ${kind} (${VERDICT_LABELS[insight.verdict] ?? insight.verdict})`, traceId });
  }

  narrator.summary([
    ["Compras", plan.length],
    ["Serviços no trace distribuído", "loja-web, estoque, pagamentos"],
    ["Compras com falha", plan.filter((k) => k === "falha").length],
  ]);
  narrator.traces(rows);
  narrator.look("abra cada trace: a cascata mostra onde o tempo foi gasto e onde quebrou");
}

runDemo(demo);
