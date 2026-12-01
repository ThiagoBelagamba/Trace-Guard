/**
 * Microsserviço da loja usado pelo `pnpm demo:apm`, executado como processo filho (um por serviço,
 * porque o SDK tem um único serviceName por processo).
 *
 *   --name <loja-web|estoque|pagamentos>  --downstream '<JSON com as URLs dos serviços chamados>'
 *
 * IPC: envia { type: "ready", port } ao subir; ao receber { type: "shutdown" } faz o flush do SDK
 * e encerra (sinais não executam handlers no Windows, por isso o encerramento é por mensagem).
 */
import http from "node:http";
import type { AddressInfo } from "node:net";
import { parseArgs } from "node:util";
import { runWithContext } from "../../../packages/sdk/src/core/context.ts";
import { bindContext } from "../../../packages/sdk/src/core/hooks.ts";
import { continueOrCreateContext, init, shutdown } from "../../../packages/sdk/src/index.ts";
import { loadDemoEnv } from "../lib/env.ts";
import { SLOW_GATEWAY_MS } from "../logic/apm.ts";

const { values } = parseArgs({
  options: { name: { type: "string" }, downstream: { type: "string", default: "{}" } },
});
const name = values.name ?? "";
const downstream = JSON.parse(values.downstream ?? "{}") as Record<string, string>;
const env = loadDemoEnv();

init({
  serviceName: name,
  endpoint: `${env.apiUrl}/api/v1/ingest`,
  apiKey: env.apiKey,
  flushIntervalMs: 500,
  rasp: { enabled: false },
});

/** GET via node:http (interceptado pelo SDK). O http.get interceptado aceita só (options, callback). */
function call(url: string): Promise<number> {
  const target = new URL(url);
  return new Promise((resolve) => {
    const options = { hostname: target.hostname, port: target.port, path: `${target.pathname}${target.search}`, timeout: 5000 };
    const req = http.get(options, (res) => {
      res.resume();
      res.on("end", () => resolve(res.statusCode ?? 500));
    });
    req.on("timeout", () => req.destroy(new Error("timeout")));
    req.on("error", () => resolve(502));
  });
}

async function route(url: URL): Promise<{ status: number; body: unknown }> {
  if (name === "estoque" && url.pathname === "/reservar") {
    const sku = url.searchParams.get("sku") ?? "SKU-1";
    const status = await call(`${downstream.deposito}/sku/${encodeURIComponent(sku)}`);
    return { status: status < 400 ? 200 : 502, body: { reservado: status < 400, sku } };
  }

  if (name === "pagamentos" && url.pathname === "/cobrar") {
    const modo = url.searchParams.get("modo") ?? "normal";
    const target =
      modo === "falha"
        ? `${downstream.gatewayFora}/autorizar`
        : `${downstream.gateway}/autorizar${modo === "lenta" ? `?ms=${SLOW_GATEWAY_MS}` : ""}`;
    const status = await call(target);
    return { status: status < 400 ? 200 : 502, body: { aprovado: status < 400 } };
  }

  if (name === "loja-web" && url.pathname === "/checkout") {
    const modo = url.searchParams.get("modo") ?? "normal";
    const reserva = await call(`${downstream.estoque}/reservar?sku=SKU-${Math.ceil(Math.random() * 50)}`);
    if (reserva >= 400) return { status: 502, body: { pedido: "falhou", etapa: "estoque" } };
    const pagamento = await call(`${downstream.pagamentos}/cobrar?modo=${modo}`);
    if (pagamento >= 400) return { status: 502, body: { pedido: "falhou", etapa: "pagamento" } };
    return { status: 200, body: { pedido: "confirmado" } };
  }

  return { status: 404, body: { error: "rota desconhecida" } };
}

const server = http.createServer((req, res) => {
  const ctx = continueOrCreateContext(req.headers);
  bindContext(ctx);
  runWithContext(ctx, () => {
    route(new URL(req.url ?? "/", "http://localhost"))
      .then(({ status, body }) => {
        res.writeHead(status, { "Content-Type": "application/json" });
        res.end(JSON.stringify(body));
      })
      .catch(() => {
        res.writeHead(500).end();
      });
  });
});

server.listen(0, "127.0.0.1", () => {
  process.send?.({ type: "ready", port: (server.address() as AddressInfo).port });
});

process.on("message", (message: { type?: string }) => {
  if (message?.type !== "shutdown") return;
  server.close();
  server.closeAllConnections();
  void shutdown().finally(() => process.exit(0));
});

// Se o processo pai morrer, o canal IPC fecha: encerra junto para não sobrar processo.
process.on("disconnect", () => {
  void shutdown().finally(() => process.exit(0));
});
