# Comandos de demonstração para a banca — Plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Cinco comandos (`pnpm demo:apm|alertas|rasp|uptime|copiloto`) que simulam situações reais com começo, meio e fim, narradas no terminal, sem alterar a aplicação.

**Architecture:** Scripts TypeScript em `scripts/demo/`, executados com `tsx` e importando o código-fonte do SDK e do backend por caminho relativo (mesmo padrão de `scripts/experiments/`). Um núcleo em `scripts/demo/lib/` cuida de ambiente, narração, cliente da API, tráfego HTTP cru e ciclo de vida (limpeza no Ctrl+C). A lógica pura de cada comando fica em `scripts/demo/logic/` e tem testes vitest. O IO fica nos arquivos `demo-*.ts`.

**Tech Stack:** Node ≥ 20 (máquina do autor: 24), TypeScript, `tsx`, `vitest` 3.2.4, `node:http`, `node:child_process` (`fork` com IPC).

**Spec:** `docs/superpowers/specs/2026-11-30-demo-commands-design.md`

## Global Constraints

- Não alterar nada em `apps/` nem em `packages/`. Fora de `scripts/demo/` e `docs/`, o único arquivo modificado é o `package.json` da raiz (entradas de `scripts`).
- Tudo funciona sem internet: só serviços locais.
- Nenhum comando deixa processo, servidor ou monitor ativo ao terminar, nem com Ctrl+C.
- Tráfego que precisa gerar telemetria pelo SDK usa `http.request`/`http.get` (o SDK só intercepta `node:http`/`node:https`; o `fetch` não é interceptado). Tráfego contra a `demo-api` usa `http.request` com cabeçalhos exatos (o `fetch` injeta `Accept-Language: *`). Chamadas à API do backend usam `fetch`.
- Variáveis: `TRACEGUARD_API_URL` (padrão `http://localhost:3001`), `DEMO_API_URL` (padrão `http://localhost:4000`), `API_KEY` ou `TRACEGUARD_API_KEY`, `DEMO_UPTIME_HOST` (padrão `localhost`). O `.env` da raiz é carregado com `process.loadEnvFile` quando existir, e o ambiente do processo tem precedência.
- Texto ao usuário em português. Cores ANSI só com TTY e sem `NO_COLOR`.
- Pré-requisito de import: `packages/shared/dist` construído (`pnpm build` ou `pnpm --filter @traceguard/shared build`).
- Valores do produto usados nas cenas: pesos RASP `sequential_scan` 60, `bot_user_agent` 50, `rate_limit` 40, `missing_headers` 20; limiar 70; `sequentialScanThreshold` 20; regras `error_rate` 20%/5 min, `error_count` 10/5 min, `error_burst` 3/1 min, "RASP: bots detectados" 3/5 min, `uptime_down` 2 consecutivas; job de uptime a cada 15 s; `intervalSec` mínimo 10.

## Review Focus

1. Backend com `API_KEY` e comando sem a chave: HTTP 401 vira uma mensagem clara ("defina API_KEY no .env…") e código de saída 1, sem stack trace. Teste em `Task 1` (`createApiClient` com 401).
2. Backend ou `demo-api` fora do ar: a checagem prévia diz qual comando subir (`pnpm dev`, `pnpm dev:demo-api`) e sai com código 1. Teste em `Task 1` (`preflight`).
3. Ctrl+C no meio da cena: processos filhos, servidores locais e o monitor de uptime são limpos uma única vez, na ordem inversa. Teste em `Task 1` (`createCleanup`).
4. Backend no Docker e URL do monitor inacessível: a espera termina com a dica sobre `DEMO_UPTIME_HOST`, em vez de travar. Teste em `Task 1` (`waitFor` com timeout e `hint`).
5. Copiloto sem evento RASP ou com backend sem LLM: o comando orienta (`pnpm demo:rasp`; linha para subir o backend com o LLM) em vez de quebrar. Testes em `Task 3` (`pickTarget`, `sourceLabel`).

---

### Task 0: Branch e commit do design

- [ ] **Step 1:** `git switch -c feat/demo-commands`
- [ ] **Step 2: Commit**

```bash
git add docs/superpowers/specs/2026-11-30-demo-commands-design.md docs/superpowers/plans/2026-11-30-demo-commands.md
git commit -m "docs: design and plan for presentation demo commands"
```

---

### Task 1: Núcleo `scripts/demo/lib/`

**Files:**
- Create: `scripts/demo/lib/env.ts`, `narrate.ts`, `api.ts`, `traffic.ts`, `run.ts`
- Test: `scripts/demo/lib/env.test.ts`, `narrate.test.ts`, `api.test.ts`, `traffic.test.ts`, `run.test.ts`

**Interfaces (produz):**

```ts
// env.ts
export interface DemoEnv { apiUrl: string; demoApiUrl: string; apiKey?: string; uptimeHost: string }
export function readDemoEnv(source: Record<string, string | undefined>): DemoEnv;
export function loadDemoEnv(): DemoEnv; // carrega <raiz>/.env com process.loadEnvFile (try/catch) e chama readDemoEnv(process.env)

// narrate.ts
export function formatElapsed(ms: number): string; // "mm:ss"
export interface NarratorOptions { color?: boolean; write?: (line: string) => void; now?: () => number }
export interface Narrator {
  title(name: string, subtitle: string): void;
  step(text: string): void;   // "[mm:ss] N. text", N começa em 1
  info(text: string): void;   // linha indentada
  look(where: string): void;  // "→ No dashboard: <where>"
  ok(text: string): void; warn(text: string): void; fail(text: string): void;
  summary(rows: Array<[label: string, value: string | number]>): void;
  traces(rows: Array<{ label: string; traceId: string }>): void; // traceId sempre completo
}
export function createNarrator(opts?: NarratorOptions): Narrator;

// api.ts
export class DemoError extends Error { readonly hint?: string; constructor(message: string, hint?: string) }
export interface ApiClient {
  get<T>(path: string): Promise<T>;
  post<T>(path: string, body: unknown): Promise<T>;
  patch<T>(path: string, body: unknown): Promise<T>;
  del(path: string): Promise<void>;
  mcp<T>(method: string, params?: Record<string, unknown>): Promise<T>; // JSON-RPC 2.0 em POST /api/v1/mcp, id incremental; devolve `result`
}
export function createApiClient(env: DemoEnv, fetchImpl?: typeof fetch): ApiClient;
export interface HealthCheck { name: string; url: string; hint: string }
export function preflight(checks: HealthCheck[], fetchImpl?: typeof fetch): Promise<void>; // DemoError na primeira falha
export function waitFor<T>(probe: () => Promise<T | null | undefined>,
  opts: { timeoutMs: number; intervalMs?: number; what: string; hint?: string; sleep?: (ms: number) => Promise<void>; now?: () => number }): Promise<T>;
export function waitForTrace(api: ApiClient, traceId: string,
  opts?: { timeoutMs?: number; minEvents?: number; minRasp?: number }): Promise<TraceDetail>; // usa waitFor sobre GET /api/v1/traces/:id (404 = ainda não)

// traffic.ts
export interface TraceCtx { traceId: string; spanId: string; traceparent: string }
export function newTraceCtx(): TraceCtx;
export function randomIp(): string; // faixas de documentação 203.0.113.0/24 e 198.51.100.0/24, último octeto 1–254
export type Profile = "browser" | "googlebot" | "python-requests" | "headless-chrome";
export function profileHeaders(profile: Profile): Record<string, string>;
export interface RawResponse { status: number; body: string }
export function rawRequest(url: string, opts: { method?: string; headers: Record<string, string>; timeoutMs?: number }): Promise<RawResponse>;

// run.ts
export interface Cleanup { add(fn: () => unknown | Promise<unknown>): void; run(): Promise<void> }
export function createCleanup(): Cleanup; // run() executa uma vez só, em ordem inversa, engolindo erros
export interface DemoContext { env: DemoEnv; api: ApiClient; narrator: Narrator; cleanup: Cleanup; args: string[] }
export function runDemo(main: (ctx: DemoContext) => Promise<void>): void;
```

`runDemo`: monta o contexto, registra SIGINT (limpeza e depois `exit(130)`), executa `main`, sempre roda a limpeza, imprime `DemoError` com `narrator.fail(message)` + `narrator.info(hint)` e sai com 1. Erro inesperado sai com 1 e mostra a mensagem (sem stack, salvo `DEMO_DEBUG=1`).

Perfis (`profileHeaders`): `browser` = UA de Chrome (Windows, `Chrome/131.0.0.0`), `Accept: text/html,application/json;q=0.9,*/*;q=0.8`, `Accept-Language: pt-BR,pt;q=0.9,en;q=0.8`. `googlebot` = `Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)`, `Accept: text/html`, `Accept-Language: en`. `python-requests` = `python-requests/2.31.0`, `Accept: */*`, sem `Accept-Language`. `headless-chrome` = mesmo UA de `browser`, `Accept: application/json`, sem `Accept-Language`.

- [ ] **Step 1: Escrever os testes que devem falhar**
  - `env.test.ts`: `readDemoEnv({})` → `{ apiUrl: "http://localhost:3001", demoApiUrl: "http://localhost:4000", apiKey: undefined, uptimeHost: "localhost" }`. Barra final removida de `TRACEGUARD_API_URL`. `API_KEY: "  "` com `TRACEGUARD_API_KEY: "k2"` → `apiKey === "k2"`. `API_KEY` vence `TRACEGUARD_API_KEY`.
  - `narrate.test.ts`: `formatElapsed(0) === "00:00"`, `formatElapsed(75_400) === "01:15"`. Com `color: false` e `write` coletando linhas: duas chamadas a `step` geram linhas contendo `"1. "` e `"2. "`. Nenhuma linha contém `"\u001b["`. `traces([{ label: "bot", traceId: "a".repeat(32) }])` imprime os 32 caracteres.
  - `api.test.ts`: com `fetchImpl` falso devolvendo 401, `get("/api/v1/events")` rejeita com `DemoError`, e `hint` contém `"API_KEY"`. Com `apiKey: "k"`, o header `x-api-key: k` é enviado. `mcp("tools/list")` envia `{ jsonrpc: "2.0", id: 1, method: "tools/list" }` e devolve `result`; resposta com `error` rejeita com `DemoError` contendo a mensagem do erro. `preflight([{ name: "backend", url, hint: "rode pnpm dev" }])` com `fetch` rejeitando → `DemoError` com `hint === "rode pnpm dev"`. `waitFor` com probe sempre `null`, `now`/`sleep` falsos e `timeoutMs: 1000` → `DemoError` com mensagem contendo o `what` e o `hint` repassado. `waitFor` devolve o primeiro valor não nulo.
  - `traffic.test.ts`: `newTraceCtx().traceparent` casa com `/^00-[0-9a-f]{32}-[0-9a-f]{16}-01$/` e contém `traceId` e `spanId`. `randomIp()` casa com `/^(203\.0\.113|198\.51\.100)\.(\d+)$/`, com octeto entre 1 e 254. `profileHeaders("headless-chrome")` e `profileHeaders("python-requests")` não têm `Accept-Language` (em qualquer caixa). `profileHeaders("browser")` tem. O UA de `googlebot` contém `Googlebot`. `rawRequest` contra um `http.createServer` local registra os cabeçalhos recebidos: `accept-language` ausente quando o perfil não o define.
  - `run.test.ts`: `createCleanup()` com três funções registradas (a do meio lança) executa na ordem 3, 2, 1. Uma segunda chamada a `run()` não executa nada de novo.
- [ ] **Step 2:** `pnpm vitest run scripts/demo/lib`. Esperado: FAIL (módulos inexistentes).
- [ ] **Step 3:** Implementar os cinco módulos com as assinaturas acima.
- [ ] **Step 4:** `pnpm vitest run scripts/demo/lib`. Esperado: PASS.
- [ ] **Step 5: Commit** `git add scripts/demo/lib && git commit -m "feat(demo): shared runtime for presentation demo commands"`

---

### Task 2: `pnpm demo:rasp` — ataque à vitrine

**Files:**
- Create: `scripts/demo/logic/rasp.ts`, `scripts/demo/demo-rasp.ts`
- Test: `scripts/demo/logic/rasp.test.ts`
- Modify: `package.json` (raiz), com `"demo:rasp": "tsx scripts/demo/demo-rasp.ts"`

**Interfaces:**
- Consome: Task 1 (`runDemo`, `preflight`, `rawRequest`, `profileHeaders`, `newTraceCtx`, `randomIp`, `waitFor`, `waitForTrace`).
- Produz:

```ts
export type RaspActor = "cliente" | "googlebot" | "bot-python" | "scraper-disfarcado";
export interface SentRequest { actor: RaspActor; traceId: string; path: string; status: number }
export interface ActorTally { actor: RaspActor; requests: number; allowed: number; logged: number; blocked: number; threats: Record<string, number> }
export function tallyRasp(sent: SentRequest[], events: RaspEvent[]): ActorTally[];
// blocked = status 403; logged = status 2xx com evento RASP no mesmo traceId; allowed = 2xx sem evento.
// threats conta o threatType dos eventos do ator. A saída segue a ordem de RaspActor acima.
export function firstBlocked(sent: SentRequest[], actor: RaspActor): SentRequest | undefined;
```

Cena (cada ator com o próprio `randomIp()` em `X-Forwarded-For` e um `newTraceCtx()` por requisição em `traceparent`):
1. `cliente` (`browser`): `/api/products` e depois 4 produtos aleatórios distintos.
2. `googlebot`: `/api/products` e 2 produtos.
3. `bot-python` (`python-requests`): 5 tentativas em `/api/products/<id>`, com pausa de ~300 ms (narração: "insiste…").
4. `scraper-disfarcado` (`headless-chrome`): `/api/products/1` até `/api/products/25`, em sequência, com ~80 ms entre requisições. Narrar quando passa a receber 403.
5. Esperar o flush do RASP (sondar `GET /api/v1/rasp/events?limit=100` com `waitFor` até achar o `traceId` do último bloqueio), calcular `tallyRasp` e imprimir o placar por ator. Usar `waitForTrace(…, { minRasp: 1 })` nos dois `traceId`s destacados: o 1º bloqueio do `bot-python` e o 1º bloqueio do `scraper-disfarcado`.
6. `look`: aba Segurança, e na aba Alertas as regras "RASP: pico de ameaças" e "bots detectados".

Preflight: backend `GET /health` (dica `pnpm dev`) e `demo-api` `GET /health` (dica `pnpm dev:demo-api`).

- [ ] **Step 1: Testes que devem falhar** em `rasp.test.ts`: `tallyRasp` com envios de `cliente` (200, sem evento), `scraper-disfarcado` (dois 200 com evento `missing_headers` `logged` e um 403 com evento `sequential_scan`) e `bot-python` (403 com evento `bot_user_agent`) dá `cliente {allowed:1, logged:0, blocked:0}`, `scraper-disfarcado {allowed:0, logged:2, blocked:1, threats:{missing_headers:2, sequential_scan:1}}` e `bot-python {blocked:1}`. Ator sem envio não aparece. `firstBlocked(sent, "scraper-disfarcado")` devolve o primeiro 403 desse ator.
- [ ] **Step 2:** `pnpm vitest run scripts/demo/logic/rasp.test.ts`. Esperado: FAIL.
- [ ] **Step 3:** Implementar `logic/rasp.ts` e `demo-rasp.ts` e adicionar o script no `package.json`.
- [ ] **Step 4:** `pnpm vitest run scripts/demo/logic/rasp.test.ts`. Esperado: PASS.
- [ ] **Step 5: Verificação ponta a ponta** (com `pnpm docker:up`, `pnpm dev` e `pnpm dev:demo-api`): `pnpm demo:rasp` termina em menos de 30 s.
  - Esperado no placar: `cliente` e `googlebot` com 0 bloqueados; `bot-python` com 5 bloqueados; `scraper-disfarcado` com ~20 registrados e ~5 bloqueados.
  - Os dois `traceId`s abrem no dashboard.
  - Sem `pnpm dev:demo-api`, sai com código 1 e a dica.
- [ ] **Step 6: Commit** `git add scripts/demo/logic/rasp* scripts/demo/demo-rasp.ts package.json && git commit -m "feat(demo): rasp storefront attack scene"`

---

### Task 3: `pnpm demo:copiloto` — agente MCP, LLM × heurístico

**Files:**
- Create: `scripts/demo/logic/copiloto.ts`, `scripts/demo/demo-copiloto.ts`
- Test: `scripts/demo/logic/copiloto.test.ts`
- Modify: `package.json` (raiz), com `"demo:copiloto": "tsx scripts/demo/demo-copiloto.ts"`

**Interfaces:**
- Consome: Task 1 (`runDemo`, `api.mcp`, `preflight`). `synthesizeTraceInsight(detail: TraceDetail): TraceInsight` de `../../apps/backend/src/traces/insight.ts`. Tipos de `../../packages/shared/src/index.ts`.
- Produz:

```ts
export interface LockedField { label: string; equal: boolean; heuristic: string; llm: string }
export function compareLockedFields(heuristic: TraceInsight, llm: TraceInsight): LockedField[];
// rótulos, nesta ordem: "Veredito" (verdict), "Severidade" (severity), "Categoria da causa raiz" (rootCause.category),
// "Serviço da causa raiz" (rootCause.service), "Span da causa raiz" (rootCause.spanId),
// "Pilares correlacionados" (correlatedPillars, unidos por ", "), "Cadeia causal" (causalChain, igualdade elemento a elemento; valor = "<n> passos")
export function pickTarget(events: RaspEvent[], argTraceId?: string): string | null;
// argTraceId vence; senão, o 1º evento `blocked` (a lista vem do mais recente para o mais antigo); senão, o 1º evento; senão, null
export function parseInvestigateResult(result: unknown): { trace: TraceDetail; insight: TraceInsight };
// lê content[0].text (JSON); result.isError → DemoError com o texto
export type SourceKind = "llm" | "fallback" | "no-llm";
export function sourceKind(insight: TraceInsight): SourceKind;
export function sourceLabel(insight: TraceInsight): string;
// "LLM (<model>)" | "Motor Causal · LLM indisponível (<motivo>)" | "Motor Causal (backend sem LLM configurado)"
// motivos: timeout → "timeout", http_error → "erro HTTP", network_error → "falha de rede",
// invalid_response → "resposta inválida", rejected_output → "resposta rejeitada pelo filtro", rate_limited → "limite de chamadas"
export const LLM_START_HINT: string;
// "AI_API_URL=http://localhost:11434/v1 AI_MODEL=qwen2.5:3b-instruct AI_TIMEOUT_MS=30000 pnpm dev:backend"
```

Cena:
1. `initialize`, imprimindo o `serverInfo.name` e o `protocolVersion`.
2. `tools/list`, imprimindo os nomes das 3 ferramentas.
3. `tools/call list_security_threats` com `{ limit: 20 }`, e depois `pickTarget` com o `args[0]` opcional. Se der `null`, lançar `DemoError("Nenhum evento RASP registrado", "rode pnpm demo:rasp antes ou passe um traceId")`.
4. `tools/call investigate_trace`, cronometrado. A narração avisa que o LLM pode levar de 10 a 30 s.
5. Calcular `synthesizeTraceInsight(trace)` localmente e imprimir:
   - **Bloco "Travado pelo Motor Causal":** cada `LockedField` com ✓ e o rótulo "idêntico nas duas versões". Se houver divergência, `warn` com os dois valores.
   - **Bloco "Redação":** para título, narrativa e recomendações, a versão "Heurístico" e depois a versão "LLM".
6. Rodapé com `sourceLabel`, o tempo e o `traceId`. `look`: abrir o mesmo `traceId` no dashboard (o diagnóstico do drawer é o mesmo, via HTTP).

Variações conforme `sourceKind`:
- `fallback`: o bloco "Redação" mostra só o heurístico, e o comando explica que o produto caiu para o determinístico.
- `no-llm`: mostra o diagnóstico determinístico e `LLM_START_HINT`. Sai com código 0.

- [ ] **Step 1: Testes que devem falhar** em `copiloto.test.ts`:
  - `compareLockedFields(a, { ...a, headline: "x", narrative: "y", recommendations: ["z"] })` → 7 campos, todos com `equal: true`.
  - Com `verdict` diferente → só "Veredito" com `equal: false`.
  - `pickTarget([logged, blocked1, blocked2])` → `traceId` de `blocked1`.
  - `pickTarget([], "abc")` → `"abc"`; `pickTarget([])` → `null`.
  - `parseInvestigateResult({ content: [{ type: "text", text: JSON.stringify({ trace, insight }) }] })` devolve os dois objetos.
  - `{ isError: true, content: [{ text: "Trace não encontrado: x" }] }` → `DemoError`.
  - `sourceKind`/`sourceLabel` para `{ source: "llm", model: "qwen2.5:3b-instruct" }` → `"LLM (qwen2.5:3b-instruct)"`.
  - `{ source: "causal-engine", llmFallback: "timeout" }` → `"Motor Causal · LLM indisponível (timeout)"`.
  - `{ source: "causal-engine" }` → kind `"no-llm"`.
- [ ] **Step 2:** `pnpm vitest run scripts/demo/logic/copiloto.test.ts`. Esperado: FAIL.
- [ ] **Step 3:** Implementar `logic/copiloto.ts`, `demo-copiloto.ts` e o script no `package.json`.
- [ ] **Step 4:** `pnpm vitest run scripts/demo/logic/copiloto.test.ts`. Esperado: PASS.
- [ ] **Step 5: Verificação ponta a ponta**:
  - (a) Backend sem LLM, depois de `pnpm demo:rasp`: `pnpm demo:copiloto` mostra o diagnóstico do bloqueio e `LLM_START_HINT`, com código 0.
  - (b) Se o Ollama estiver disponível, backend com `LLM_START_HINT`: os 7 campos travados aparecem com ✓ e a redação aparece nas duas versões.
  - (c) `pnpm demo:copiloto <traceId-inexistente-de-32-hex>`: sai com código 1 e a mensagem "Trace não encontrado".
- [ ] **Step 6: Commit** `git add scripts/demo/logic/copiloto* scripts/demo/demo-copiloto.ts package.json && git commit -m "feat(demo): mcp copilot scene comparing llm and causal engine"`

---

### Task 4: `pnpm demo:alertas` — incidente em produção

**Files:**
- Create: `scripts/demo/logic/alertas.ts`, `scripts/demo/demo-alertas.ts`
- Test: `scripts/demo/logic/alertas.test.ts`
- Modify: `package.json` (raiz), com `"demo:alertas": "tsx scripts/demo/demo-alertas.ts"`

**Interfaces:**
- Consome: Task 1. `init`, `shutdown` e `withTraceAsync` de `../../packages/sdk/src/index.ts` (no próprio processo).
- Produz:

```ts
export const ERROR_RULE_TYPES: readonly AlertRuleType[]; // ["error_rate", "error_count", "error_burst"]
export function rulesPossiblyInCooldown(alerts: AlertFired[], rules: AlertRule[], now: number): string[];
// nomes das regras de erro com alerta não suprimido cujo firedAt está a menos de cooldownMin da hora `now`
export interface StatsDelta { fired: number; suppressed: number; suppressionRate: number } // taxa = round(100 * suppressed / (fired + suppressed)) do delta; 0 se o total for 0
export function statsDelta(before: AlertStats, after: AlertStats): StatsDelta;
```

Cena (serviço `api-pedidos`, `init` com `flushIntervalMs: 1000`, `rasp: { enabled: false }`; o `console.log` do SDK é silenciado durante o `init` e o `shutdown`):
1. Checagem prévia e `rulesPossiblyInCooldown` (`GET /api/v1/alerts?limit=100` e `GET /api/v1/alerts/rules`). Se a lista não estiver vazia: `warn` "as regras X podem estar em cooldown; para a cena completa, reinicie o backend". Segue mesmo assim.
2. Ler `GET /api/v1/alerts/stats` como `before`.
3. Rajada 1: 20 pedidos, cada um num `withTraceAsync`, com 3 tentativas `http.get` para `http://127.0.0.1:<porta fechada>/pagamentos/cobrar`. A porta é obtida abrindo e fechando um servidor efêmero. Guardar o `traceId` do 1º pedido.
4. Esperar o alerta: sondar `/api/v1/alerts?limit=20` com `waitFor` até aparecerem alertas acionáveis novos (`firedAt` depois do início). Narrar as notificações (título e regra). Pausa de 15 s com contagem regressiva.
5. Rajada 2: 10 pedidos × 3 tentativas. Esperar os novos alertas suprimidos.
6. `shutdown()`. Ler `after` com `statsDelta` (sondando até ficar estável por 2 leituras ou até 10 s).
7. Resumo: "erros gerados" (90), "linha de base ingênua" (90 notificações), acionáveis, suprimidos, taxa e o `traceId` do 1º pedido (`waitForTrace(…, { minEvents: 3 })`). `look`: aba Alertas, "Acionáveis" × "Ruído filtrado".

- [ ] **Step 1: Testes que devem falhar** em `alertas.test.ts`:
  - `rulesPossiblyInCooldown`: alerta não suprimido de `error_rate` (cooldown 15) disparado há 5 min → inclui o nome da regra.
  - Disparado há 20 min → não inclui.
  - Alerta suprimido → não inclui.
  - Regra `rasp_threat_count` → não inclui.
  - `statsDelta({fired:3, suppressed:3, suppressionRate:50}, {fired:6, suppressed:9, suppressionRate:60})` → `{fired:3, suppressed:6, suppressionRate:67}`.
  - Delta zero → taxa 0.
- [ ] **Step 2:** `pnpm vitest run scripts/demo/logic/alertas.test.ts`. Esperado: FAIL.
- [ ] **Step 3:** Implementar `logic/alertas.ts`, `demo-alertas.ts` e o script no `package.json`.
- [ ] **Step 4:** `pnpm vitest run scripts/demo/logic/alertas.test.ts`. Esperado: PASS.
- [ ] **Step 5: Verificação ponta a ponta** com o backend recém-reiniciado: `pnpm demo:alertas` termina em menos de 40 s.
  - Esperado: acionáveis ≥ 3 (as três regras de erro) e suprimidos ≥ 3.
  - Rodar de novo logo em seguida: aparece o aviso de cooldown, e as novas notificações saem suprimidas.
- [ ] **Step 6: Commit** `git add scripts/demo/logic/alertas* scripts/demo/demo-alertas.ts package.json && git commit -m "feat(demo): production incident alert fatigue scene"`

---

### Task 5: `pnpm demo:uptime` — a API do parceiro caiu

**Files:**
- Create: `scripts/demo/logic/uptime.ts`, `scripts/demo/demo-uptime.ts`
- Test: `scripts/demo/logic/uptime.test.ts`
- Modify: `package.json` (raiz), com `"demo:uptime": "tsx scripts/demo/demo-uptime.ts"`

**Interfaces:**
- Consome: Task 1.
- Produz:

```ts
export const DEMO_MONITOR_NAME = "api-parceiro";
export const DEMO_UPTIME_PORT = 4310; // sobrescrevível por DEMO_UPTIME_PORT
export function monitorUrl(host: string, port: number): string; // `http://${host}:${port}/health`
export function newChecksSince(checks: UptimeCheck[], monitorId: string, sinceIso: string): UptimeCheck[]; // em ordem cronológica crescente
export function findUptimeAlert(alerts: AlertFired[], monitorId: string): AlertFired | undefined; // metadata.monitorId === monitorId
```

Cena (cada espera usa `waitFor` com `timeoutMs` de 40 s, sondando a cada 2 s; a dica de timeout cita `DEMO_UPTIME_HOST=host.docker.internal` quando o backend roda no Docker):
1. Subir o servidor local (`GET /health` → 200 `{status:"ok"}`).
2. `GET /api/v1/uptime/monitors`, apagar (`DELETE`) os que se chamam `DEMO_MONITOR_NAME` e criar um novo (`POST`, `intervalSec: 10`, `timeoutMs: 3000`, `expectedStatus: 200`). Registrar na limpeza: `PATCH enabled:false` e o fechamento do servidor.
3. Esperar a 1ª checagem `up` (`GET /api/v1/uptime/checks?monitorId=…&limit=10`).
4. Fechar o servidor (`server.close()` e `closeAllConnections()`). Narrar "queda real: conexões recusadas".
5. Esperar 2 checagens `down` e o alerta (`GET /api/v1/alerts?limit=50` + `findUptimeAlert`).
6. Reabrir o servidor na mesma porta e esperar a checagem `up`.
7. `PATCH enabled:false`, fechar o servidor e imprimir o resumo da linha do tempo (horário de cada fase) e o título do alerta. `look`: aba Uptime e aba Alertas.

A narração de cada espera mostra "aguardando a próxima checagem do backend (a cada 15 s)…".

- [ ] **Step 1: Testes que devem falhar** em `uptime.test.ts`:
  - `monitorUrl("host.docker.internal", 4310) === "http://host.docker.internal:4310/health"`.
  - `newChecksSince` filtra pelo monitor e por `checkedAt > since`, em ordem crescente, mesmo com a entrada decrescente (como a API devolve).
  - `findUptimeAlert` acha pelo `metadata.monitorId` e ignora alertas sem `metadata`.
- [ ] **Step 2:** `pnpm vitest run scripts/demo/logic/uptime.test.ts`. Esperado: FAIL.
- [ ] **Step 3:** Implementar `logic/uptime.ts`, `demo-uptime.ts` e o script no `package.json`.
- [ ] **Step 4:** `pnpm vitest run scripts/demo/logic/uptime.test.ts`. Esperado: PASS.
- [ ] **Step 5: Verificação ponta a ponta**: `pnpm demo:uptime` termina em menos de 90 s, com a sequência up → down → down + alerta → up.
  - No fim, o monitor aparece pausado na aba Uptime.
  - Ctrl+C durante a fase "down": o monitor fica pausado e a porta 4310 fica livre (`netstat -ano | findstr 4310` vazio).
- [ ] **Step 6: Commit** `git add scripts/demo/logic/uptime* scripts/demo/demo-uptime.ts package.json && git commit -m "feat(demo): partner api outage and recovery uptime scene"`

---

### Task 6: `pnpm demo:apm` — checkout da loja

**Files:**
- Create: `scripts/demo/logic/apm.ts`, `scripts/demo/services/shop-service.ts`, `scripts/demo/demo-apm.ts`
- Test: `scripts/demo/logic/apm.test.ts`
- Modify: `package.json` (raiz), com `"demo:apm": "tsx scripts/demo/demo-apm.ts"`

**Interfaces:**
- Consome: Task 1. No filho: `init` e `shutdown` (`packages/sdk/src/index.ts`), `continueOrCreateContext` (`packages/sdk/src/core/traceparent.ts`), `runWithContext` (`core/context.ts`) e `bindContext` (`core/hooks.ts`).
- Produz:

```ts
// logic/apm.ts
export type CheckoutKind = "normal" | "lenta" | "falha";
export function checkoutPlan(normalCount: number): CheckoutKind[]; // normalCount × "normal", depois "lenta", depois "falha"
export function expectedTelemetry(plan: CheckoutKind[]): { total: number; errors: number; maxErrorsPerTrace: number };
// por compra: loja-web→estoque (info), estoque→deposito (info), loja-web→pagamentos (info), pagamentos→gateway (info, ou error na "falha")
export const SLOW_GATEWAY_MS = 800;

// services/shop-service.ts — processo filho
// argv: --name <loja-web|estoque|pagamentos> --downstream '<json Record<string,string>>'
// IPC filho→pai: { type: "ready"; port: number }; pai→filho: { type: "shutdown" } → await shutdown() → process.exit(0)
// init({ serviceName: name, endpoint: `${apiUrl}/api/v1/ingest`, apiKey, flushIntervalMs: 500, rasp: { enabled: false } })
// cada requisição recebida: ctx = continueOrCreateContext(headers); bindContext(ctx); runWithContext(ctx, handler); chamadas de saída via http.get
// rotas: estoque GET /reservar?sku= → deposito /sku/<sku>
//        pagamentos GET /cobrar?modo=normal|lenta|falha → gateway /autorizar (lenta: ?ms=800; falha: URL de porta fechada); erro de rede → 502
//        loja-web GET /checkout?modo= → estoque, depois pagamentos; devolve o status final
```

No pai (sem SDK): os *stubs* `deposito` e `gateway-bancario` (`/autorizar?ms=N` responde depois de N ms) e o `fork` dos filhos com `execArgv: ["--import", "tsx"]`, `cwd` na raiz e `stdio: ["ignore", "ignore", "pipe", "ipc"]`. A ordem de subida é `estoque` e `pagamentos` e depois `loja-web`, com as URLs reais. A limpeza envia `shutdown` a cada filho, espera o `exit` (timeout de 5 s, depois `kill`) e fecha os *stubs*.

Cena: `checkoutPlan(6)`. Cada compra é disparada em `loja-web` com `rawRequest` e `traceparent` de `newTraceCtx()`, e a narração dá uma linha por compra (status e tempo). No fim, shutdown dos filhos (flush) e `waitForTrace` dos três `traceId`s destacados (a 1ª normal, a lenta e a falha; `minEvents` 4). Resumo com os três `traceId`s e o veredito esperado no Copiloto (`normal`, `degraded`, `incident`). `look`: aba Eventos, filtrar pelos serviços `loja-web`, `estoque` e `pagamentos`.

- [ ] **Step 1: Testes que devem falhar** em `apm.test.ts`:
  - `checkoutPlan(6)` tem 8 itens, terminando em `"lenta"` e `"falha"`.
  - `expectedTelemetry(checkoutPlan(6))` → `total === 32`, `errors === 1`, `maxErrorsPerTrace === 1`.
  - Anti-meta: `errors / total < 0.2`, `errors < 10` e `maxErrorsPerTrace < 3`.
- [ ] **Step 2:** `pnpm vitest run scripts/demo/logic/apm.test.ts`. Esperado: FAIL.
- [ ] **Step 3:** Implementar `logic/apm.ts`, `services/shop-service.ts`, `demo-apm.ts` e o script no `package.json`.
- [ ] **Step 4:** `pnpm vitest run scripts/demo/logic/apm.test.ts`. Esperado: PASS.
- [ ] **Step 5: Verificação ponta a ponta**: `pnpm demo:apm` termina em menos de 30 s.
  - O trace da falha mostra eventos de `loja-web`, `estoque` e `pagamentos`, com um `error`.
  - `GET /api/v1/traces/<id>/insight` devolve `normal`, `degraded` e `incident` nos três destacados.
  - Nenhum alerta novo em `/api/v1/alerts`.
  - Depois do comando, não sobra processo `node` dos filhos (no Windows: `tasklist | findstr node`, comparando antes e depois).
- [ ] **Step 6: Commit** `git add scripts/demo/logic/apm* scripts/demo/services scripts/demo/demo-apm.ts package.json && git commit -m "feat(demo): multi-service checkout apm scene"`

---

### Task 7: Roteiro e verificação final

**Files:**
- Create: `scripts/demo/README.md`

- [ ] **Step 1:** Escrever o README:
  - Tabela dos 5 comandos: o que simulam, duração e o que mostrar no dashboard.
  - Pré-requisitos (`pnpm build`, `pnpm docker:up`, `pnpm dev`, `pnpm dev:demo-api`, backend com o LLM via `LLM_START_HINT` e modelo aquecido).
  - Variáveis de configuração.
  - O roteiro de ≈ 3 min da seção 7 do design, com o aviso de reiniciar o backend antes de apresentar.
- [ ] **Step 2:** `pnpm test`. Esperado: todos os testes passam (os 361 existentes mais os novos).
- [ ] **Step 3:** Ensaiar o roteiro completo com o backend recém-reiniciado: Uptime num terminal; RASP → Copiloto → Alertas → APM no outro. Esperado: cada comando termina sozinho, e o conjunto cabe em ~3 min de execução.
- [ ] **Step 4:** `git status`. Esperado: nada modificado em `apps/` nem em `packages/`.
- [ ] **Step 5: Commit** `git add scripts/demo/README.md && git commit -m "docs(demo): presentation script for demo commands"`
