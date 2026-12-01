# Comandos de demonstração para a banca — Design

Data: 2026-11-30 · Status: aguardando aprovação

## 1. Intenção

Na defesa do TCC, a demonstração da aplicação tem cerca de **3 minutos** dentro de uma apresentação de no máximo 10. Os comandos atuais (`pnpm dev:demo`, `pnpm dev:demo:stress`, `pnpm demo:scrape`) geram tráfego, mas não contam uma história, e o `dev:demo` depende de internet (`jsonplaceholder.typicode.com`).

Objetivo: **um comando por módulo**, cada um simulando uma situação real com **começo, meio e fim**, narrado no terminal de forma legível no projetor, terminando sozinho e deixando o dashboard pronto para ser mostrado (com `traceId`s para clicar).

## 2. Metas, não-metas e anti-metas

**Metas**
- Cinco comandos: `demo:apm`, `demo:alertas`, `demo:rasp`, `demo:uptime`, `demo:copiloto`.
- Cada um termina sozinho e não deixa nada rodando (processos filhos encerrados, monitor de uptime pausado).
- Funcionam **sem internet** (apenas serviços locais).
- Cada um pode ser executado isoladamente e repetido nos ensaios sem herdar estado que estrague a cena.
- Narração curta: etapas numeradas, o que observar no dashboard, resumo final com números reais lidos da API e `traceId`s.

**Não-metas**
- Não alterar nada em `apps/` nem em `packages/` (código, configuração ou dependências). Só o `package.json` da raiz ganha novas entradas de `scripts`.
- Não é um experimento: sem veredito, sem registro em `docs/tcc/`.
- Não há um comando "roda tudo"; a ordem é dada pelo roteiro da apresentação.

**Anti-metas (seria falha mesmo funcionando)**
- Um comando que deixa algo checando ou gerando tráfego em segundo plano.
- O comando de APM disparar alertas e roubar a cena (e o cooldown) do comando de Alertas.
- Log técnico do SDK poluindo a tela do projetor.
- Depender de rede externa.

## 3. Restrições

- Monorepo pnpm, Node ≥ 20 (máquina do autor: Node 24, Windows 11). Scripts em TypeScript executados com `tsx` (já é devDependency da raiz).
- O SDK só gera evento APM em chamadas HTTP **de saída** (`patchHttp`); resposta 5xx vira `info`, falha de rede vira `error`. Requisição recebida não gera evento.
- `init()` do SDK é um singleton por processo, com um único `serviceName`.
- Regras de alerta semeadas (todas com `service = NULL`, chave de cooldown `ruleId:all`, cooldown **em memória**): `error_rate` 20% / 5 min / cooldown 15; `error_count` 10 / 5 min / 10; `error_burst` 3 no mesmo trace / 1 min / 5; `rasp_threat_count` 5 / 5 min / 10; "RASP: bots detectados" 3 / 5 min / 15; `uptime_down` 2 consecutivas / cooldown 15 por `monitorId`.
- `demo-api`: `trust proxy` ligado (IP via `X-Forwarded-For`), `maxRequestsPerMinute` 60, `sequentialScanThreshold` 20, `blockThreshold` 70, rate limiter em memória por IP quando sem `REDIS_URL`. `missing_headers` vale em `/api/*` sem `Accept` ou `Accept-Language`. O `fetch` do Node injeta `Accept-Language: *` — por isso o tráfego RASP usa `http.request` (mesma razão de `scripts/experiments/rasp-eval.ts`).
- Uptime: o job do backend roda a cada **15 s** (fixo); `intervalSec` mínimo 10; `DELETE` de monitor apaga as checagens em cascata.
- Copiloto: o backend lê `AI_API_URL`, `AI_MODEL`, `AI_TIMEOUT_MS` na inicialização; o LLM só reescreve `headline`, `narrative` e `recommendations`; a resposta MCP de `investigate_trace` é `{ trace, insight }` em `content[0].text`. Cache do insight por trace: 60 s.
- Pré-requisito de import: o código-fonte do SDK e do backend importa `@traceguard/shared`, resolvido para `packages/shared/dist` — exige `pnpm build` (ou ao menos `pnpm --filter @traceguard/shared build`).

## 4. Abordagens consideradas

| | Abordagem | Trade-off |
|---|---|---|
| **A (escolhida)** | Scripts em `scripts/demo/` rodados com `tsx`, importando o código-fonte por caminho relativo (padrão de `scripts/experiments/`), com um módulo comum de narração/ambiente; só o `package.json` da raiz muda. | Não toca a aplicação e segue convenção existente; imports relativos são menos elegantes que importar um pacote. |
| B | Novo pacote `apps/demo-cenarios` dependendo de `@traceguard/sdk`. | Dependências limpas, mas cria "aplicação nova" em `apps/` e exige build/filtros. |
| C | Estender `demo-app` e `demo-api`. | Altera pacotes da aplicação — descartada pela restrição. |

O autor escolheu **A**.

## 5. Estrutura

```
scripts/demo/
  lib/
    narrate.ts      # título, etapas numeradas, "olhe no dashboard", cronômetro, resumo, cores (respeita NO_COLOR)
    env.ts          # carrega .env da raiz (process.loadEnvFile, se existir), URLs e API_KEY
    api.ts          # cliente da API do backend (x-api-key quando houver), checagens prévias, espera por trace persistido
    traffic.ts      # requisições via http.request com cabeçalhos exatos e traceparent controlado
  services/
    shop-service.ts # processo filho genérico: um microsserviço com o SDK (usado pelo demo:apm)
  demo-apm.ts
  demo-alertas.ts
  demo-rasp.ts
  demo-uptime.ts
  demo-copiloto.ts
```

Entradas novas no `package.json` da raiz: `demo:apm`, `demo:alertas`, `demo:rasp`, `demo:uptime`, `demo:copiloto` → `tsx scripts/demo/<arquivo>.ts`. Os comandos antigos permanecem.

**Configuração (variáveis, todas opcionais):** `TRACEGUARD_API_URL` (padrão `http://localhost:3001`), `DEMO_API_URL` (padrão `http://localhost:4000`), `API_KEY` (ou `TRACEGUARD_API_KEY`), `DEMO_UPTIME_HOST` (padrão `localhost`; `host.docker.internal` quando o backend roda no Docker), portas locais dos serviços simulados.

**Comportamento comum**
- Checagem prévia: `GET /health` do backend (e da `demo-api` no RASP/Copiloto). Falha → mensagem com o comando a rodar (`pnpm dev`, `pnpm dev:demo-api`) e saída com código ≠ 0.
- Antes de dizer "abra o trace", esperar o trace persistido (`GET /api/v1/traces/:id` ≠ 404, com timeout) — a ingestão passa pelo RabbitMQ.
- Resumo final com números lidos da API (deltas antes/depois quando fizer sentido) e `traceId`s completos.
- Ctrl+C encerra filhos e servidores locais antes de sair.

## 6. Os comandos

### 6.1 `pnpm demo:apm` — checkout da loja (~20 s)

Atores: três microsserviços, **cada um um processo filho com o SDK** (`loja-web`, `estoque`, `pagamentos`, com `rasp.enabled: false`, flush curto) e dois *stubs* HTTP locais sem SDK (`deposito`, `gateway-bancario`). Cada serviço continua o contexto do `traceparent` recebido e faz **chamadas de saída reais** (assim todos aparecem no trace com o próprio nome):
- `loja-web` → `estoque` e → `pagamentos`;
- `estoque` → `deposito`;
- `pagamentos` → `gateway-bancario`.

O orquestrador dispara cada compra em `loja-web` com um `traceparent` gerado por ele (para conhecer o `traceId`). Nos serviços, cada requisição recebida continua o trace com `continueOrCreateContext` + `bindContext` + `runWithContext` do código-fonte do SDK — o mesmo que o `raspMiddleware` faz —, porque o SDK não cria contexto para requisições recebidas sozinho.

História:
1. 5–6 compras normais (tudo < 500 ms).
2. 1 compra lenta: gateway responde em ~800 ms.
3. 1 compra com falha: gateway fora do ar (porta fechada) → `pagamentos` registra `error` e devolve 502 → `loja-web` registra a resposta 502.
4. Fim: três `traceId`s (normal, lenta, falha); no Copiloto, os vereditos esperados são `normal`, `degraded` e `incident`.

Cuidado com alertas: a proporção de erros fica bem abaixo dos limiares (1 erro em ~25 eventos; nenhum trace com 3 erros), para **não** disparar regra e não pôr as regras em cooldown.

Encerramento dos filhos: por IPC (mensagem "shutdown" → `shutdown()` do SDK faz o flush → `exit`), porque no Windows sinais não executam *handlers*. Saída dos filhos silenciada (só erros).

### 6.2 `pnpm demo:alertas` — incidente em produção (~25 s)

Ator: serviço `api-pedidos` com o SDK (no próprio processo), cujo banco/dependência caiu (porta fechada). Cada pedido é um trace com 3 tentativas que falham (gera `error_burst`).

1. Checagem: se houver, nas últimas janelas de cooldown, alertas acionáveis das regras de erro (`/api/v1/alerts` + `/api/v1/alerts/rules`), avisar que a cena pode sair "suprimida" e que basta reiniciar o backend (o cooldown fica em memória). O aviso é "possivelmente", porque o backend pode ter sido reiniciado.
2. Rajada 1 (~20 pedidos × 3 tentativas) → as três regras disparam notificações acionáveis.
3. Pausa de ~15 s ("a falha continua…").
4. Rajada 2 (~10 pedidos × 3) → registrada como suprimida pelo cooldown.
5. Fim: "N erros → linha de base ingênua de N notificações → X acionáveis, Y suprimidas, taxa Z%" (deltas de `/api/v1/alerts/stats`) e o `traceId` de um pedido da rajada.

Webhook: se `ALERT_WEBHOOK_URL` estiver configurado no backend, as notificações acionáveis vão naturalmente; o comando não depende disso.

### 6.3 `pnpm demo:rasp` — ataque à vitrine (~20 s, requer `pnpm dev:demo-api`)

Cada ator usa um IP aleatório (`X-Forwarded-For`) e um `traceparent` gerado pelo comando, com `http.request` e cabeçalhos exatos.
1. **Cliente real** (Chrome + `Accept` + `Accept-Language`) navega pela lista e por alguns produtos → permitido.
2. **Googlebot** → permitido (whitelist).
3. **Scraper `python-requests`** (sem `Accept-Language`) → bloqueado na 1ª requisição (bot 50 + cabeçalhos 20 = 70). Ele insiste ~5 vezes, todas bloqueadas, o que leva a regra "RASP: bots detectados" (≥ 3 em 5 min) a disparar de verdade.
4. **Scraper disfarçado** (UA de Chrome + `Accept`, sem `Accept-Language`, como clientes HTTP automatizados) varre produtos em sequência: as primeiras requisições passam e ficam **registradas** como suspeitas (score 20); ao passar de 20 rotas distintas, varredura confirmada → **bloqueado** (60 + 20 = 80).
5. Fim: placar permitidos × registrados × bloqueados por tipo de ameaça, `traceId`s do bloqueio do bot e do bloqueio por varredura, e menção às regras "RASP: pico de ameaças" / "bots detectados" na aba Alertas.

### 6.4 `pnpm demo:uptime` — a API do parceiro caiu (~60–75 s; iniciar primeiro, em terminal separado)

1. Remove o monitor `api-parceiro` de uma execução anterior, se existir, e cria um novo (`intervalSec` 10) apontando para um servidor local subido pelo comando (`DEMO_UPTIME_HOST`). Monitor novo = `monitorId` novo = cooldown de `uptime_down` zerado, então ensaios não estragam a cena.
2. Aguarda a primeira checagem **up**.
3. Derruba o servidor (queda real, conexão recusada).
4. Aguarda duas checagens **down** e o alerta "Uptime: api-parceiro indisponível".
5. Sobe o servidor de novo e aguarda a checagem **up** (recuperação).
6. **Pausa** o monitor (`PATCH enabled: false`) — o histórico fica visível na aba Uptime e nada continua checando. Fecha o servidor e sai.

Cada espera mostra o progresso ("aguardando próxima checagem do backend…") e tem timeout com mensagem clara (por exemplo, URL inacessível a partir do backend em Docker).

### 6.5 `pnpm demo:copiloto` — agente de IA via MCP (~15–30 s)

Mensagem para a banca: **o LLM ajuda na redação, mas nunca muda o veredito.**

Pré-requisito: backend iniciado com o LLM configurado, por exemplo `AI_API_URL=http://localhost:11434/v1 AI_MODEL=qwen2.5:3b-instruct AI_TIMEOUT_MS=30000`, e o modelo "aquecido" antes da apresentação.

1. Age como um cliente MCP real em `POST /api/v1/mcp`: `initialize` → `tools/list` (mostra as 3 ferramentas) → `list_security_threats` → escolhe o **bloqueio RASP mais recente** (ou usa o `traceId` passado como argumento: `pnpm demo:copiloto <traceId>`). Sem evento RASP, orienta a rodar `pnpm demo:rasp` antes.
2. `tools/call investigate_trace` com cronômetro (tempo do LLM).
3. Roda localmente o próprio Motor Causal da aplicação (`synthesizeTraceInsight`, importado de `apps/backend/src/traces/insight.ts`) sobre o `trace` devolvido pelo MCP.
4. Impressão em dois blocos, um abaixo do outro:
   - **Travado pelo Motor Causal:** veredito, severidade, categoria e serviço da causa raiz, pilares correlacionados, cadeia causal — cada item com ✓ "idêntico nas duas versões", comparado programaticamente.
   - **Redação:** título, narrativa e recomendações — heurístico, depois LLM.
5. Rodapé: modelo, tempo da chamada e origem.

Casos de borda:
- `source = "causal-engine"` com `llmFallback` → mostra o motivo ("LLM indisponível: timeout") e explica que o produto caiu para o determinístico (mesma mensagem: o veredito nunca depende do LLM).
- `source = "causal-engine"` sem `llmFallback` → o backend está sem LLM; mostra o diagnóstico determinístico e a linha de comando para iniciar o backend com o LLM.
- Se algum campo travado divergir (não deveria), o comando mostra a divergência em vez de esconder.

Fora do escopo: injetar texto malicioso ao vivo para mostrar o filtro — o Experimento 5 mostrou que paráfrase passa (H3a); fica como resposta oral.

## 7. Roteiro sugerido (≈ 3 min)

Antes de entrar na sala: `pnpm docker:up`, backend com LLM, dashboard e `demo-api` no ar; modelo aquecido; **reiniciar o backend** para zerar cooldowns.

1. Terminal 2: `pnpm demo:uptime` (corre sozinho ~70 s).
2. Terminal 1: `pnpm demo:rasp` → aba Segurança → clicar no `traceId` do bloqueio.
3. `pnpm demo:copiloto` → mostrar os blocos "travado" × "redação".
4. `pnpm demo:alertas` → aba Alertas (acionáveis × suprimidos).
5. Aba Uptime: queda, alerta e recuperação já registrados.
6. `pnpm demo:apm` se sobrar tempo ou se a banca pedir o checkout.

O roteiro também entra como seção em `scripts/demo/README.md`.

## 8. Testes

Lógica pura (formatação da narração, comparação de campos travados, cálculo de deltas, montagem de cabeçalhos/traceparent, seleção do evento RASP) com testes vitest em `scripts/demo/**/*.test.ts` — `vitest.config.ts` já inclui `scripts/**/*.test.ts`. A execução ponta a ponta de cada comando é verificada manualmente com a stack local no ar.

## 9. Decisões do autor × decisões do builder

**Decididas pelo autor na conversa:** um comando por módulo, incluindo Copiloto/MCP; começo, meio e fim, sem nada rodando depois; ~3 min no total; checkout da loja (APM); incidente em produção (Alertas); ataque à vitrine (RASP); queda e recuperação do parceiro (Uptime); Copiloto comparando LLM × heurístico em evento já registrado, mostrando que o veredito não muda; abordagem A.

**Decididas por mim (Claude), sujeitas a revisão:** nomes `demo:*`; tudo offline; um processo por microsserviço no APM; APM abaixo dos limiares de alerta; aviso de cooldown no comando de Alertas; IPs aleatórios no RASP; monitor de uptime recriado a cada execução e pausado no fim; seleção automática do último bloqueio no Copiloto com `traceId` opcional; dois blocos verticais em vez de colunas; sem injeção maliciosa ao vivo.

**Deixadas ao builder:** quantidades exatas por cena dentro das faixas, portas locais, cores, textos da narração, timeouts de espera.
