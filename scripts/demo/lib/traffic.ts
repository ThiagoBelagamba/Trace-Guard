import { randomBytes, randomInt } from "node:crypto";
import http from "node:http";

export interface TraceCtx {
  traceId: string;
  spanId: string;
  traceparent: string;
}

export function newTraceCtx(): TraceCtx {
  const traceId = randomBytes(16).toString("hex");
  const spanId = randomBytes(8).toString("hex");
  return { traceId, spanId, traceparent: `00-${traceId}-${spanId}-01` };
}

/** IP de faixas reservadas para documentação (RFC 5737). */
export function randomIp(): string {
  const prefix = randomInt(2) === 0 ? "203.0.113" : "198.51.100";
  return `${prefix}.${randomInt(1, 255)}`;
}

export type Profile = "browser" | "googlebot" | "python-requests" | "headless-chrome";

const CHROME_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

export function profileHeaders(profile: Profile): Record<string, string> {
  switch (profile) {
    case "browser":
      return {
        "User-Agent": CHROME_UA,
        Accept: "text/html,application/json;q=0.9,*/*;q=0.8",
        "Accept-Language": "pt-BR,pt;q=0.9,en;q=0.8",
      };
    case "googlebot":
      return {
        "User-Agent": "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
        Accept: "text/html",
        "Accept-Language": "en",
      };
    case "python-requests":
      return { "User-Agent": "python-requests/2.31.0", Accept: "*/*" };
    case "headless-chrome":
      return { "User-Agent": CHROME_UA, Accept: "application/json" };
  }
}

export interface RawResponse {
  status: number;
  body: string;
}

/** Requisição com `node:http` e só os cabeçalhos pedidos (o `fetch` injetaria Accept-Language). */
export function rawRequest(
  url: string,
  opts: { method?: string; headers: Record<string, string>; timeoutMs?: number }
): Promise<RawResponse> {
  return new Promise((resolve, reject) => {
    const req = http.request(
      url,
      { method: opts.method ?? "GET", headers: opts.headers, timeout: opts.timeoutMs ?? 10_000 },
      (res) => {
        let body = "";
        res.setEncoding("utf8");
        res.on("data", (chunk: string) => (body += chunk));
        res.on("end", () => resolve({ status: res.statusCode ?? 0, body }));
        res.on("error", reject);
      }
    );
    req.on("timeout", () => req.destroy(new Error(`timeout em ${url}`)));
    req.on("error", reject);
    req.end();
  });
}
