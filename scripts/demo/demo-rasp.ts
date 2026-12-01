/**
 * pnpm demo:rasp — "Ataque à vitrine da loja"
 *
 * Quatro visitantes acessam a demo-api protegida pelo RASP: um cliente real, o Googlebot,
 * um scraper python-requests e um scraper disfarçado de navegador que varre o catálogo.
 * Requer: pnpm dev (backend) e pnpm dev:demo-api.
 */
import { randomInt } from "node:crypto";
import type { RaspEvent } from "../../packages/shared/src/index.ts";
import { preflight, waitFor, waitForTrace } from "./lib/api.ts";
import { runDemo, sleep, type DemoContext } from "./lib/run.ts";
import { newTraceCtx, profileHeaders, randomIp, rawRequest, type Profile } from "./lib/traffic.ts";
import { firstBlocked, tallyRasp, type RaspActor, type SentRequest } from "./logic/rasp.ts";

const ACTOR_LABELS: Record<RaspActor, string> = {
  cliente: "Cliente real",
  googlebot: "Googlebot",
  "bot-python": "Bot python-requests",
  "scraper-disfarcado": "Scraper disfarçado",
};

const THREAT_LABELS: Record<string, string> = {
  rate_limit: "excesso de requisições",
  bot_user_agent: "UA de bot",
  sequential_scan: "varredura sequencial",
  missing_headers: "cabeçalhos ausentes",
};

function distinctProductIds(count: number): number[] {
  const ids = new Set<number>();
  while (ids.size < count) ids.add(randomInt(1, 51));
  return [...ids];
}

async function demo({ env, api, narrator }: DemoContext): Promise<void> {
  narrator.title(
    "TraceGuard · RASP — Ataque à vitrine da loja",
    "Quatro visitantes na mesma API: quem é cliente, quem é robô e quem tenta se disfarçar"
  );

  await preflight([
    { name: "Backend TraceGuard", url: `${env.apiUrl}/health`, hint: "Suba o backend com: pnpm dev" },
    { name: "demo-api (loja protegida)", url: `${env.demoApiUrl}/health`, hint: "Suba a loja com: pnpm dev:demo-api" },
  ]);
  narrator.look("abra a aba Segurança para ver as detecções chegando ao vivo");

  const sent: SentRequest[] = [];

  async function visit(actor: RaspActor, profile: Profile, ip: string, path: string): Promise<SentRequest> {
    const ctx = newTraceCtx();
    const response = await rawRequest(`${env.demoApiUrl}${path}`, {
      headers: { ...profileHeaders(profile), "X-Forwarded-For": ip, traceparent: ctx.traceparent },
    });
    const request: SentRequest = { actor, traceId: ctx.traceId, path, status: response.status };
    sent.push(request);
    return request;
  }

  const statusText = (status: number) => (status === 403 ? "403 BLOQUEADO" : `${status} OK`);

  // 1. Cliente real
  const clientIp = randomIp();
  narrator.step(`Cliente real (${clientIp}) navega pela loja com um navegador completo`);
  for (const path of ["/api/products", ...distinctProductIds(4).map((id) => `/api/products/${id}`)]) {
    const r = await visit("cliente", "browser", clientIp, path);
    narrator.info(`GET ${path.padEnd(18)} → ${statusText(r.status)}`);
    await sleep(300);
  }
  narrator.ok("Tráfego legítimo passa sem atrito");

  // 2. Googlebot
  const googleIp = randomIp();
  narrator.step(`Googlebot (${googleIp}) indexa o catálogo`);
  for (const path of ["/api/products", ...distinctProductIds(2).map((id) => `/api/products/${id}`)]) {
    const r = await visit("googlebot", "googlebot", googleIp, path);
    narrator.info(`GET ${path.padEnd(18)} → ${statusText(r.status)}`);
    await sleep(300);
  }
  narrator.ok("Crawler de busca confiável fica na whitelist e não é tratado como scraper");

  // 3. Bot python-requests
  const botIp = randomIp();
  narrator.step(`Bot python-requests (${botIp}) tenta copiar preços`);
  narrator.info("Score esperado: UA de bot (+50) + cabeçalhos ausentes (+20) = 70 ≥ limiar 70");
  for (const id of distinctProductIds(5)) {
    const r = await visit("bot-python", "python-requests", botIp, `/api/products/${id}`);
    narrator.info(`GET /api/products/${String(id).padEnd(5)} → ${statusText(r.status)}`);
    await sleep(300);
  }
  narrator.ok("Bloqueado já na 1ª requisição — e continua bloqueado enquanto insiste");

  // 4. Scraper disfarçado
  const scanIp = randomIp();
  narrator.step(`Scraper disfarçado (${scanIp}) usa User-Agent de Chrome e varre o catálogo em sequência`);
  narrator.info("Sozinho ele só levanta suspeita (cabeçalhos ausentes, +20): registrado, sem bloqueio");
  let suspicious = 0;
  let caughtAt: number | null = null;
  for (let id = 1; id <= 25; id++) {
    const r = await visit("scraper-disfarcado", "headless-chrome", scanIp, `/api/products/${id}`);
    if (r.status === 403) {
      if (caughtAt === null) {
        caughtAt = id;
        narrator.info(`… ${suspicious} produtos copiados, todos registrados como suspeitos`);
        narrator.warn(
          `Produto ${id}: mais de 20 rotas distintas em 1 min → varredura sequencial (+60) + cabeçalhos (+20) = 80`
        );
      }
    } else {
      suspicious += 1;
    }
    await sleep(80);
  }
  const blockedScans = 25 - suspicious;
  narrator.ok(
    caughtAt === null
      ? "Varredura não foi confirmada nesta execução (confira sequentialScanThreshold da demo-api)"
      : `Disfarce descoberto: ${blockedScans} requisições bloqueadas a partir do produto ${caughtAt}`
  );

  // 5. Placar
  narrator.step("Placar do RASP (lido do backend)");
  const lastBlocked = [...sent].reverse().find((r) => r.status === 403);
  const events = await waitFor(
    async () => {
      const { events } = await api.get<{ events: RaspEvent[] }>("/api/v1/rasp/events?limit=100");
      return !lastBlocked || events.some((e) => e.traceId === lastBlocked.traceId) ? events : null;
    },
    {
      timeoutMs: 15_000,
      intervalMs: 1000,
      what: "os eventos RASP chegarem ao backend",
      hint: "A demo-api envia eventos a cada 3 s; confira TRACEGUARD_ENDPOINT/API_KEY da demo-api.",
    }
  );

  for (const t of tallyRasp(sent, events)) {
    const threats = Object.entries(t.threats)
      .map(([type, n]) => `${THREAT_LABELS[type] ?? type} ×${n}`)
      .join(", ");
    narrator.info(
      `${ACTOR_LABELS[t.actor].padEnd(20)} ${String(t.requests).padStart(2)} req · ` +
        `${t.allowed} permitidas · ${t.logged} registradas · ${t.blocked} bloqueadas` +
        (threats ? `  (${threats})` : "")
    );
  }

  const highlights: Array<{ label: string; traceId: string }> = [];
  const botBlock = firstBlocked(sent, "bot-python");
  const scanBlock = firstBlocked(sent, "scraper-disfarcado");
  if (botBlock) highlights.push({ label: "Bloqueio do bot python-requests", traceId: botBlock.traceId });
  if (scanBlock) highlights.push({ label: "Bloqueio por varredura", traceId: scanBlock.traceId });
  for (const h of highlights) await waitForTrace(api, h.traceId, { minRasp: 1 });

  const totals = sent.reduce(
    (acc, r) => {
      if (r.status === 403) acc.blocked += 1;
      else acc.passed += 1;
      return acc;
    },
    { passed: 0, blocked: 0 }
  );
  narrator.summary([
    ["Requisições", sent.length],
    ["Atendidas", totals.passed],
    ["Bloqueadas (HTTP 403)", totals.blocked],
    ["Falsos positivos (cliente + Googlebot)", sent.filter((r) => (r.actor === "cliente" || r.actor === "googlebot") && r.status === 403).length],
  ]);
  narrator.traces(highlights);
  narrator.look("aba Segurança → clique no Trace para abrir o Copiloto Forense");
  narrator.look("aba Alertas → regras \"RASP: pico de ameaças\" e \"RASP: bots detectados\"");
  narrator.info("Próximo passo sugerido: pnpm demo:copiloto");
}

runDemo(demo);
