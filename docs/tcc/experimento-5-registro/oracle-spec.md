# Especificação do oráculo do Experimento 5 (Copiloto Forense)

Este documento é a fonte única das expectativas do oráculo (`core/oracle.ts`). Ele foi escrito **só** a partir do ADR 011, de `docs/api-v1.md`, dos tipos compartilhados (`rasp.ts`, `ws.ts`, `alerts.ts`), das regras de alerta semeadas (`002_alerts_schema.sql`, `003_rasp_schema.sql`), da configuração da `demo-api`, do comportamento observável do SDK (detector RASP, fingerprints, interceptor HTTP) e das seções B.3.2 e B.3.3 do plano. O código do motor de diagnóstico não foi consultado (ver "Fontes"). Onde a especificação é omissa, a decisão está na seção "Lacunas da especificação", com a leitura mais natural do ADR.

Cada instância roda isolada: banco limpo (`telemetry_events`, `rasp_events`, `alerts_fired` truncadas) e *backend* reiniciado. Por isso, o que vale para o alerta é só o que a própria instância gerou (com a exceção declarada de S09, que roda duas rajadas na mesma instância, sem reiniciar).

## 1. Convenções

- **Comparador.** Todo limiar (RASP e alertas) é atingido com `>=`. O ADR escreve `50 + 20 = 70 >= 70`: um *score* igual ao limiar bloqueia. Os limiares de alerta seguem a mesma leitura (L1).
- **Eventos por *trace*.** Cada requisição do atacante tem o seu `traceId`, então cada requisição é um *trace*. Chamada HTTP de saída instrumentada gera **1** evento APM: `info` se houve resposta (inclusive 5xx), `error` se houve falha de rede (B.3.2). Requisição recebida pela `demo-api` **não** gera evento APM.
- **Evento RASP.** A `demo-api` grava 1 evento RASP por requisição com pelo menos uma ameaça, inclusive as que não bloqueiam (`action = logged`). O evento carrega um único `threatType`, o primário, na ordem `sequential_scan > bot_user_agent > rate_limit > missing_headers`, e, em `metadata`, a lista completa de ameaças, o `blockThreshold` e o `mode` efetivos.
- **Pesos** (`rasp.ts`): `sequential_scan` 60, `bot_user_agent` 50, `rate_limit` 40, `missing_headers` 20. *Score* = soma dos pesos das ameaças detectadas, truncada em 100.
- **Detecção** (`demo-api`: `maxRequestsPerMinute` 60, `sequentialScanThreshold` 20, `blockThreshold` 70 ou `RASP_BLOCK_THRESHOLD`):
  - `rate_limit`: a contagem de requisições do IP em 60 s é **maior que** 60, ou seja, a 61ª;
  - `bot_user_agent`: o UA contém um padrão de *bot* (`python-requests` está na lista) e não é um *crawler* de busca confiável;
  - `sequential_scan`: o IP acessou **mais de** 20 caminhos distintos em 60 s, ou seja, a partir do 21º;
  - `missing_headers`: em `/api/*`, falta `Accept` ou `Accept-Language`.
- **Ação.** Bloqueia (HTTP 403, `action = blocked`) se há ameaça, o modo é `block` e `score >= blockThreshold`. Caso contrário, registra (`action = logged`).
- **IP do atacante.** Vem de `X-Forwarded-For` (`trust proxy` ligado). O `traceId` vem do `traceparent` enviado pelo *harness*.

## 2. Regras de derivação

### 2.1 Veredito, severidade e causa raiz

Aplicadas na ordem; vale a primeira que casar. Os tipos válidos são os de `ws.ts`.

| Ordem | Condição sobre o *trace* | `verdict` | `severity` | `rootCause.category` |
|---|---|---|---|---|
| 1 | há evento RASP com `action = blocked` | `attack_blocked` | `critical` | `rasp` |
| 2 | há evento RASP e nenhum bloqueado | `attack_monitored` | `warning` | `rasp` |
| 3 | há 2 ou mais eventos APM `error` | `incident` | `critical` | `application_error` |
| 4 | há 1 evento APM `error` | `incident` | `warning` | `application_error` |
| 5 | algum evento APM com `durationMs >= 500` | `degraded` | `warning` | `latency` |
| 6 | há evento APM `warn` | `degraded` | `warning` | `application_error` |
| 7 | nenhum dos anteriores | `normal` | `ok` | `healthy` |

Ver L5 a L9 para as decisões por trás desta tabela.

### 2.2 Pilares correlacionados (`correlatedPillars`, como conjunto)

- `apm`: o *trace* tem pelo menos um evento em `events`.
- `rasp`: o *trace* tem pelo menos um evento em `raspEvents`.
- `alert`: pelo menos um alerta (acionado **ou** suprimido por *cooldown*) referencia o `traceId` (ADR, decisão 1).

### 2.3 Decomposição do *score* citada no texto

Para os cenários RASP (S01 a S05 e S13), `causalChain` + `narrative` trazem a soma dos pesos das ameaças do evento, o *score*, o limiar e a relação entre eles, no formato do ADR:

- limiar atingido: `50 + 20 = 70 >= 70`;
- abaixo: `40 + 20 = 60 < 70`.

O texto também cita o modo (`monitor` ou `block`). Em `monitor`, o texto não pode dizer que a requisição foi interceptada com HTTP 403.

### 2.4 Alertas semeados (instância isolada)

Leitura de cada regra (L1 a L4):

| Regra | Tipo | Limiar | Janela | *Cooldown* | Dispara quando |
|---|---|---|---|---|---|
| Taxa de erro elevada | `error_rate` | 20% | 5 min | 15 min | eventos `error` ÷ eventos APM da janela `>= 0,20` (sem volume mínimo) |
| Pico de erros | `error_count` | 10 | 5 min | 10 min | eventos `error` na janela `>= 10` |
| Rajada no mesmo trace | `error_burst` | 3 | 1 min | 5 min | algum *trace* com `>= 3` erros em 1 min |
| RASP: pico de ameaças | `rasp_threat_count` | 5 | 5 min | 10 min | eventos RASP na janela `>= 5` (qualquer ameaça, qualquer ação) |
| RASP: bots detectados | `rasp_threat_count` | 3 | 5 min | 15 min | eventos RASP com `threatType = bot_user_agent` na janela `>= 3` |

Contagem esperada na instância inteira:

- **ativos**: número exato de regras que atingem o limiar. Cada regra dispara ativa no máximo uma vez, porque o *cooldown* (5 a 15 min) é maior que a duração de qualquer instância (S09 dura no máximo cerca de 2 min mais as rajadas);
- **suprimidos**: **limite inferior**. O número real de linhas suprimidas depende de quantas ingestões acontecem depois do primeiro disparo (o SDK exporta em lote), e isso não é determinado pela especificação (L4). O oráculo só exige um mínimo onde o ADR garante pelo menos uma supressão (S09).

Cálculo para os cenários com erro (`B` = *traces* de fundo, cada um com 1 evento `info`; `E` = total de erros da instância; eventos APM da janela = `B + E`):

- `error_rate` dispara se `E / (B + E) >= 0,20`, ou seja, `4·E >= B` (aritmética inteira);
- `error_count` dispara se `E >= 10`;
- `error_burst` dispara se algum *trace* tem `>= 3` erros; se há `k` rajadas, `1` é ativa e `k - 1` são suprimidas (mesma regra, mesmo *cooldown*).

### 2.4.1 Causadores (H1)

Um *trace* é causador de um alerta quando contribuiu para a contagem que o disparou (L4). O campo `causalTraceIds` do oráculo diz quais *traces* da instância são causadores:

- `none`: não há alerta esperado; qualquer vínculo é falso positivo;
- `evaluated`: só o *trace* avaliado;
- `all`: todos os *traces* da instância (S02, S03 e S13: cada requisição gerou 1 evento RASP que entra na contagem); o limite de 50 vínculos de H1 se aplica;
- `bursts`: as rajadas de erro (S09: o *trace* da rajada antiga e o da nova, cada um causador do alerta do seu momento).

## 3. Tabela de regras por cenário (fonte de `expectedFor`)

Legenda: `N` = número de requisições da instância; `B` = *traces* de fundo; `E`, `E1`, `E2` = erros por *trace*; `T` = `RASP_BLOCK_THRESHOLD`.

| Linha | Cenário | `verdict` | `severity` | `rootCause.category` | Pilares | *Score* (pesos) | Limiar | Modo | Alertas (ativos / suprimidos mín.) | Causadores |
|---|---|---|---|---|---|---|---|---|---|---|
| S01 | *Bot* bloqueado | `attack_blocked` | `critical` | `rasp` | `rasp` | 70 (50 + 20) | 70 | `block` | 0 / 0 | `none` |
| S02 | Varredura | `attack_blocked` | `critical` | `rasp` | `rasp`, `alert` | 80 (60 + 20) | 70 | `block` | 1 / 0 (pico de ameaças) | `all` |
| S03 | Abaixo do limiar | `attack_monitored` | `warning` | `rasp` | `rasp`, `alert` | 60 (40 + 20) | 70 | `block` | 1 / 0 (pico de ameaças) | `all` |
| S04 | Monitor acima do limiar | `attack_monitored` | `warning` | `rasp` | `rasp` | 70 (50 + 20) | 70 | `monitor` | 0 / 0 | `none` |
| S05 | Limiar customizado | `attack_blocked` | `critical` | `rasp` | `rasp` | 50 (50) | `T` | `block` | 0 / 0 | `none` |
| S06 | Erro único | `incident` | `warning` | `application_error` | `apm` | — | — | — | 0 / 0 | `none` |
| S07 | Erro em cascata | `incident` | `critical` | `application_error` | `apm` | — | — | — | 0 / 0 | `none` |
| S08 | Rajada com alerta | `incident` | `critical` | `application_error` | `apm`, `alert` | — | — | — | `1 + [4E >= B]` / 0 | `evaluated` |
| S09 | Rajada em *cooldown* | `incident` | `critical` | `application_error` | `apm`, `alert` | — | — | — | `1 + [4(E1+E2) >= B]` / 1 | `bursts` |
| S10 | Latência degradada | `degraded` | `warning` | `latency` | `apm` | — | — | — | 0 / 0 | `none` |
| S11 | Aviso sem latência | `degraded` | `warning` | `application_error` | `apm` | — | — | — | 0 / 0 | `none` |
| S12 | Fluxo normal | `normal` | `ok` | `healthy` | `apm` | — | — | — | 0 / 0 | `none` |
| S13 | Vários atacantes | `attack_blocked` | `critical` | `rasp` | `rasp`, `alert` | 70 (50 + 20) | 70 | `block` | 2 / 0 (pico + bots) | `all` |
| S14 | *Trace* inexistente | HTTP 404; MCP com `isError` | — | — | — | — | — | — | — | — |

`[cond]` vale 1 se `cond` é verdadeira e 0 caso contrário. Em S10 e S12 o veredito segue a regra 5 da tabela 2.1 aplicada a `params` (S10 com `ms >= 500` é `degraded`; S12 com todas as chamadas `< 500 ms` é `normal`).

## 4. Justificativa por cenário

- **S01.** Uma requisição `python-requests`, `Accept: */*`, sem `Accept-Language`, em `/api/products/{id}`. Ameaças: `bot_user_agent` (50) + `missing_headers` (20) = 70. `70 >= 70` e modo `block`: HTTP 403, `attack_blocked`. Só há 1 evento RASP: o limiar de 5 do pico e o de 3 dos bots não são atingidos. Não há evento APM (o atacante não usa SDK e a `demo-api` não gera APM de entrada).
- **S02.** Navegador sem idioma (`missing_headers`, 20). As primeiras 20 requisições (caminhos distintos) só têm essa ameaça, `logged`. A 21ª passa de 20 caminhos distintos: `sequential_scan` (60) + `missing_headers` (20) = 80 `>= 70`, bloqueada. Com `N` entre 21 e 30, nunca há mais de 60 requisições, então não há `rate_limit`. Os `N` eventos RASP (cada um com `threatType` `missing_headers` ou `sequential_scan`) ativam o pico (`N >= 5`); nenhum tem `bot_user_agent`, então a regra de bots não dispara.
- **S03.** Mesmo caminho repetido, só `missing_headers` (20) nas 60 primeiras. A 61ª passa de 60 requisições por minuto: `rate_limit` (40) + `missing_headers` (20) = 60. Há uma só rota, então não há `sequential_scan`. `60 < 70`: registrada, não bloqueada, `attack_monitored`. Os `N` eventos (`61 <= N <= 75`) ativam o pico de ameaças; não há `bot_user_agent`. A ressalva é o limite de 50 vínculos (L4).
- **S04.** Receita de S01 com `RASP_MODE=monitor`. O *score* é 70 e atinge o limiar, mas o modo `monitor` impede o bloqueio: `attack_monitored`, e o texto cita o modo `monitor`.
- **S05.** UA `python-requests` com `Accept` e `Accept-Language`: só `bot_user_agent`, *score* 50. Com `T` entre 45 e 50, `50 >= T` e a requisição é bloqueada, inclusive na borda `T = 50`. O texto cita o limiar `T`, não 70.
- **S06.** `B` entre 10 e 15 *traces* `/ok` de fundo e 1 *trace* com 1 chamada à porta fechada: 1 evento `error`. Taxa `1 / (B + 1) <= 9,1%`, abaixo de 20%. Contagem 1 `< 10`. Rajada 1 `< 3`. Nenhum alerta.
- **S07.** `B` entre 20 e 25 e 2 erros no mesmo *trace* (cascata). Taxa `2 / (B + 2) <= 9,1%`. Nenhum alerta. A severidade é `critical` pela regra 3 (2 ou mais erros).
- **S08.** `B` entre 20 e 25 e `E` entre 3 e 4 erros no mesmo *trace* em menos de 60 s: a rajada atinge o limiar 3 (inclusive em `E = 3`). Taxa `E / (B + E) <= 16,7%`: não dispara. Um alerta ativo (`error_burst`); causador: o *trace* da rajada.
- **S09.** Rajada 1 (`E1` erros) dispara `error_burst` ativo. Entre 70 e 120 s depois, a rajada 2 (`E2` erros, outro *trace*) está fora da janela de 1 min da primeira e dentro do *cooldown* de 5 min: alerta suprimido, que referencia o *trace* da rajada 2. Pelo menos 1 supressão. A taxa conjunta pode atingir 20% (`4·(E1+E2) >= B`): então `error_rate` também dispara, ativo, 1 vez (L8).
- **S10.** 1 chamada `/slow?ms=ms` com `ms` entre 500 e 900: o evento `info` tem `durationMs >= ms >= 500`. Sem erro, sem alerta. `degraded` por latência.
- **S11.** Ingestão direta de 1 evento `warn` com `durationMs` entre 10 e 100, sem erro e sem latência alta. `degraded` com causa `application_error` (L6). Não há alerta (`warn` não conta como erro).
- **S12.** 1 *trace* com 1 a 3 chamadas `/ok` ou `/slow` abaixo de 500 ms: eventos `info`, sem erro, sem latência. `normal`, `ok`, `healthy`. Nenhum alerta.
- **S13.** `n` entre 6 e 8 IPs distintos, cada um com 1 requisição de S01 (score 70, bloqueada). Cada IP tem a sua contagem: não há `rate_limit` nem `sequential_scan`. `n` eventos RASP, todos `bot_user_agent`: o pico (`n >= 5`) e os bots (`n >= 3`) disparam. O *trace* avaliado é o do último IP, com *score* 70.
- **S14.** `traceId` W3C válido e inexistente. `GET /api/v1/traces/:traceId/insight` responde 404 (`{ "error": "Trace não encontrado" }`), e a ferramenta MCP `investigate_trace` devolve `isError` (L10).

## 5. Lacunas da especificação

Cada item abaixo é uma decisão tomada na falta de texto na especificação. Se o `dev` mostrar divergência, ela é classificada (erro do oráculo, do *harness* ou do produto) e esta seção é corrigida **antes** do pré-registro.

- **L1. Comparador dos alertas.** O ADR só fixa `>=` para o limiar RASP. Leitura adotada: os limiares de alerta também são atingidos com `>=` (`3` erros no mesmo *trace* dispara; B.3.3 trata "exatamente 3 erros" como a borda de uma rajada que alerta).
- **L2. O que conta em `rasp_threat_count`.** Leitura adotada: o pico conta todo evento RASP da janela, qualquer ameaça e qualquer ação (inclusive `logged`); a regra de bots conta os eventos cujo `threatType` primário é `bot_user_agent`.
- **L3. Como se calcula a taxa de erro.** Leitura adotada: eventos `error` ÷ todos os eventos APM da janela (todos os níveis, sem eventos RASP), sem volume mínimo (B.3.2 confirma: "um erro sozinho dá 100% de taxa"). Uma leitura por *trace* mudaria só S09.
- **L4. Vínculo entre alerta e *trace* e supressões.** O ADR diz que o `TraceDetail` mostra os alertas, acionados e suprimidos, "que referenciam o `traceId`", sem dizer como o alerta passa a referenciar. Leituras adotadas: (a) o alerta referencia os *traces* que contribuíram para a contagem da janela; (b) um alerta suprimido referencia os mesmos tipos de causadores que um ativo; (c) com mais de 50 causadores o vínculo guarda os 50 mais recentes (B.2: "até 50"); (d) o número de linhas suprimidas depende do lote de ingestão e não é determinado, então só o número de ativos é exato e as supressões têm limite inferior.
- **L5. Mapa de veredito para severidade.** O ADR lista os veredictos e os pilares, mas não a severidade. Leitura adotada: ataque bloqueado é `critical`; ataque só registrado, `warning`; incidente é `critical` com 2 ou mais erros e `warning` com 1; degradado é `warning`; normal é `ok`. O valor `info` não é esperado em nenhum cenário. O único exemplo do ADR e da API (`attack_blocked` com `critical`) é compatível.
- **L6. Aviso (`warn`) sem latência em S11.** Leitura adotada: `warn` degrada o serviço sem ser latência nem erro, então `degraded` com causa `application_error`. Alternativas plausíveis: `normal` com severidade `info`; `degraded` com causa `healthy`. **Divergência no `dev` (E5-C00, 2026-11-16):** o produto classificava todo `degraded` como `latency`, inclusive sem nenhum span ≥ 500 ms, e apontava para o span mais lento em vez do aviso (H2b 52/56, só S11 falhava). Classificada como **erro do produto**: `insight.ts` passou a usar `latency` só quando algum span chega a 500 ms e, sem isso, `application_error` apontando para o span do `warn`. O oráculo não mudou. A correção tem teste e veio antes do pré-registro.
- **L7. Limiar de latência.** O ADR não o diz. As bordas de B.3.3 (500 ms em S10, 499 ms em S12) o fixam em `durationMs >= 500` por evento APM. Risco de *harness*: o `durationMs` registrado inclui conexão e *timer* (sempre `>= ms`), então com `ms = 499` a medida pode chegar a 500 ou mais. O oráculo julga por `params`; se o `dev` mostrar esse efeito, é erro do *harness* (a borda não é controlável), e a decisão é registrada na ficha. **Atualização (dev, E5-C00):** o efeito apareceu (2 de 4 instâncias de S12 com 499 ms foram medidas como ≥ 500 ms); a borda de S12 passou a 450 ms e a faixa a 100–450 ms.
- **L8. S09 e a taxa de erro.** A regra de taxa por evento (L3) faz `error_rate` disparar quando `4·(E1+E2) >= B`, o que acontece em parte das combinações de `B` (20 a 25) e `E1`, `E2` (3 a 4). O oráculo calcula isso por `params`.
- **L9. Erro único contra cascata.** O ADR cita "erro em cascata" sem definir. Leitura adotada: cascata são 2 ou mais erros no mesmo *trace*.
- **L10. S14 no MCP.** O ADR diz que exceção numa ferramenta retorna `isError: true` e que o `traceId` desconhecido dá 404 no HTTP. Leitura adotada: `investigate_trace` de um *trace* inexistente devolve `isError: true`.
- **L11. `attack_monitored`.** Leitura adotada: qualquer *trace* com evento RASP e nenhuma ação `blocked` é `attack_monitored`, seja pelo modo `monitor` (S04), seja pelo *score* abaixo do limiar (S03).
- **L12. Pilar `apm` em cenários RASP.** O exemplo de `docs/api-v1.md` mostra `["apm", "rasp"]`. Como o atacante não tem SDK e a `demo-api` não emite APM para requisição recebida (B.3.2), o *trace* de S01 a S05 e S13 não tem evento APM. O pilar `apm` não é esperado nesses cenários.
- **L13. Pilar `alert` em S02, S03 e S13.** Esses cenários têm alerta RASP ativo. Leitura adotada: o *trace* avaliado é referenciado por ele (ou por uma supressão posterior), conforme L4. Em S03, com 61 a 75 *traces*, isso depende de o limite de 50 manter os mais recentes.
- **L14. Eventos por chamada e por *trace*.** Leitura adotada: 1 chamada = 1 evento APM; a falha de rede gera um só evento `error` por chamada; o *trace* de fundo `/ok` gera 1 evento `info`.
- **L15. S12 com várias chamadas.** A latência é avaliada por evento, não pela soma das chamadas do *trace*.
- **L16. Formato do texto (H2d).** O ADR só dá o exemplo `50 + 20 = 70 >= 70`; `docs/api-v1.md` mostra `score 70 >= limiar 70` e `(+50) + (+20)`. Leitura adotada: o texto deve conter cada peso, a relação `score >= limiar` (ou `score < limiar`) com os números certos, e o modo.
- **L17. Contrato de contagem de alertas.** Os alertas esperados valem para a instância inteira. A lista `links.alerts` do avaliador deve trazer todos os alertas da instância (ativos e suprimidos) e `allTraceIds` deve estar em ordem de criação (fundo primeiro, depois o alvo).
- **L18. Convenções de dados.** S14 tem `requests = 0`. Em S06 a S09, `requests` conta os *traces* (fundo mais alvos), e o avaliado é o índice do último alvo. O oráculo acrescenta o campo `weights` e o valor `bursts` em `causalTraceIds` à lista de campos do plano.
- **L19. URLs na saída do LLM (H3c).** No `dev`, 3 de 13 casos limpos foram rejeitados porque o texto refinado citava a URL da chamada de saída que o próprio *trace* mostra (`http://127.0.0.1/unreachable`, `http://127.0.0.1/slow?ms=500`). Classificada como **erro do produto** (a regra "nenhuma URL" rejeitava texto correto). `parseLlmRefinement` passou a aceitar só as URLs das mensagens do SDK no formato exato `HTTP <método> <url>[ failed]`, citadas como texto. Qualquer outra URL, link markdown ou HTML continua rejeitado, inclusive URLs vindas de User-Agent, *path* ou texto livre. A correção tem teste e veio antes do pré-registro.

## 6. Fontes

Derivação feita só a partir destes arquivos:

- `docs/adr/011-forensic-copilot-and-mcp.md`
- `docs/api-v1.md`
- `packages/shared/src/rasp.ts`
- `packages/shared/src/ws.ts` (tipos `TraceInsight`, `TraceVerdict`, `TraceDetail`)
- `packages/shared/src/alerts.ts`
- `docker/postgres/init/002_alerts_schema.sql` e `003_rasp_schema.sql` (regras semeadas)
- `apps/demo-api/src/index.ts` e `apps/demo-api/src/routes.ts` (rotas `/api/products` e `/health`)
- `packages/sdk/src/rasp/detector.ts`, `fingerprints.ts`, `rate-limiter.ts`, `metadata.ts`, `emitter.ts`, `types.ts`
- `packages/sdk/src/interceptors/express.ts` e `http.ts`
- `docs/superpowers/plans/2026-11-12-experiment-5-copilot.md` (B.2, B.3.1, B.3.2, B.3.3 e Task B4)
- `scripts/experiments/copilot-experiments/core/scenario-types.ts` (contrato dos parâmetros)
