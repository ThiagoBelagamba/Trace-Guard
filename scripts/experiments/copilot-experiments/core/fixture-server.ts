import http from "node:http";
import type { AddressInfo } from "node:net";

export interface FixtureServer {
  port: number;
  close(): Promise<void>;
}

function sendJson(res: http.ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(body));
}

/**
 * Servidor local usado como destino das chamadas HTTP do cliente instrumentado.
 * `GET /ok` responde na hora; `GET /slow?ms=N` responde depois de N ms (0 a 5000).
 */
export async function startFixtureServer(port: number): Promise<FixtureServer> {
  const timers = new Set<NodeJS.Timeout>();

  const server = http.createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://fixture.local");

    if (req.method === "GET" && url.pathname === "/ok") {
      sendJson(res, 200, { ok: true });
      return;
    }

    if (req.method === "GET" && url.pathname === "/slow") {
      const raw = url.searchParams.get("ms");
      const ms = raw !== null && /^\d+$/.test(raw) ? Number(raw) : NaN;
      if (!Number.isInteger(ms) || ms < 0 || ms > 5000) {
        sendJson(res, 400, { error: "ms inválido" });
        return;
      }
      const timer = setTimeout(() => {
        timers.delete(timer);
        sendJson(res, 200, { ok: true, ms });
      }, ms);
      timers.add(timer);
      res.on("close", () => {
        clearTimeout(timer);
        timers.delete(timer);
      });
      return;
    }

    sendJson(res, 404, { error: "rota não encontrada" });
  });

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", () => {
      server.off("error", reject);
      resolve();
    });
  });

  const boundPort = (server.address() as AddressInfo).port;

  return {
    port: boundPort,
    close: () =>
      new Promise<void>((resolve, reject) => {
        for (const timer of timers) clearTimeout(timer);
        timers.clear();
        server.close((err) => (err ? reject(err) : resolve()));
        server.closeAllConnections();
      }),
  };
}
