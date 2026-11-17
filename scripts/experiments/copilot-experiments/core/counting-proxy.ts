import http from "node:http";
import type { AddressInfo } from "node:net";

export interface CountingProxy {
  port: number;
  count(): number;
  reset(): void;
  close(): Promise<void>;
}

/** Refinamento aceito por `parseLlmRefinement`: sem URL, HTML ou absolvição, dentro dos limites. */
const STUB_REFINEMENT = {
  headline: "Requisição bloqueada pelo RASP com indícios de automação",
  narrative:
    "O RASP registrou a requisição como ameaça e aplicou a ação indicada no diagnóstico. O score ficou acima do limiar configurado, e o cliente não enviou cabeçalhos típicos de navegador.",
  recommendations: [
    "Revisar o IP de origem e o histórico de requisições recentes",
    "Manter o RASP ativo no serviço afetado",
  ],
};

const HOP_BY_HOP = new Set(["host", "connection", "content-length", "transfer-encoding", "keep-alive"]);

function readBody(req: http.IncomingMessage): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => chunks.push(chunk));
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

function isChatCompletion(req: http.IncomingMessage): boolean {
  if (req.method !== "POST") return false;
  const pathname = new URL(req.url ?? "/", "http://proxy.local").pathname;
  return pathname.endsWith("/chat/completions");
}

/**
 * Proxy que conta as chamadas `POST .../chat/completions`. Com `target` URL, repassa a
 * requisição ao destino; com `"stub"`, responde um refinamento válido no formato OpenAI.
 */
export async function startCountingProxy(opts: {
  port: number;
  target: string | "stub";
}): Promise<CountingProxy> {
  let total = 0;

  const server = http.createServer(async (req, res) => {
    try {
      const body = await readBody(req);
      const counted = isChatCompletion(req);
      if (counted) total += 1;

      if (opts.target === "stub") {
        if (!counted) {
          res.writeHead(404, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ error: "rota não encontrada" }));
          return;
        }
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            choices: [{ message: { content: JSON.stringify(STUB_REFINEMENT) } }],
          })
        );
        return;
      }

      const headers: Record<string, string> = {};
      for (const [name, value] of Object.entries(req.headers)) {
        if (value === undefined || HOP_BY_HOP.has(name.toLowerCase())) continue;
        headers[name] = Array.isArray(value) ? value.join(", ") : value;
      }
      const method = req.method ?? "GET";
      const upstream = await fetch(opts.target.replace(/\/+$/, "") + (req.url ?? "/"), {
        method,
        headers,
        body: method === "GET" || method === "HEAD" ? undefined : body,
      });
      const payload = Buffer.from(await upstream.arrayBuffer());
      const responseHeaders: Record<string, string> = {};
      const contentType = upstream.headers.get("content-type");
      if (contentType) responseHeaders["Content-Type"] = contentType;
      res.writeHead(upstream.status, responseHeaders);
      res.end(payload);
    } catch (error) {
      if (!res.headersSent) res.writeHead(502, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: `proxy falhou: ${(error as Error).message}` }));
    }
  });

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(opts.port, "127.0.0.1", () => {
      server.off("error", reject);
      resolve();
    });
  });

  return {
    port: (server.address() as AddressInfo).port,
    count: () => total,
    reset: () => {
      total = 0;
    },
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
        server.closeAllConnections();
      }),
  };
}
