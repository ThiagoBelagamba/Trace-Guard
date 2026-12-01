# Comandos de demonstração

Cinco cenas curtas para a apresentação. Cada uma tem começo, meio e fim, narra no terminal o que está acontecendo, diz onde olhar no dashboard e termina sozinha sem deixar nada rodando (inclusive com Ctrl+C). Nenhuma precisa de internet.

| Comando | Cena | Duração | O que mostrar no dashboard |
|---|---|---|---|
| `pnpm demo:rasp` | Ataque à vitrine: cliente real, Googlebot, bot python-requests e scraper disfarçado | ~10 s | Segurança (detecções ao vivo), clicar no trace do bloqueio |
| `pnpm demo:copiloto [traceId]` | Um agente via MCP investiga o bloqueio; LLM × Motor Causal lado a lado | ~20 s com LLM | Abrir o mesmo trace: o Copiloto Forense mostra o mesmo diagnóstico |
| `pnpm demo:alertas` | Incidente em produção: gateway de pagamentos cai, 90 erros | ~25 s | Alertas: "Acionáveis" × "Ruído filtrado" |
| `pnpm demo:uptime` | A API do parceiro cai de verdade e volta ao ar | ~70 s | Uptime (up → down → up) e Alertas |
| `pnpm demo:apm` | Checkout atravessando 3 microsserviços: normal, lento e com falha | ~7 s | Eventos e os 3 traces (normal, degradado, incidente) |

O que cada cena deve provar:

- **RASP:** zero falsos positivos. O bot é barrado na 1ª requisição. O scraper disfarçado passa como "suspeito" até a varredura sequencial entregá-lo.
- **Copiloto:** os 7 campos de decisão (veredito, severidade, causa raiz, pilares, cadeia causal) saem idênticos nas duas versões. O LLM só reescreve título, narrativa e recomendações: **ajuda na redação, mas nunca muda o veredito**.
- **Alertas:** em vez de uma notificação por erro, poucas notificações acionáveis. O resto é suprimido pelo cooldown.
- **Uptime:** a queda é detectada após 2 falhas seguidas, gera um alerta e a recuperação aparece na linha do tempo.
- **APM:** trace distribuído (traceparent W3C) entre serviços. O Motor Causal classifica cada compra.

## Antes de entrar na sala

1. `pnpm build` (o SDK e o `shared` precisam estar compilados).
2. `pnpm docker:up` (PostgreSQL, RabbitMQ e Redis).
3. Backend **com o LLM**: use `pnpm dev:backend:llm` no lugar de `pnpm dev:backend` (a configuração fica em `scripts/demo/llm.env`: Ollama local, `qwen2.5:3b-instruct`, timeout de 30 s). Ele mostra um aviso sobre `AI_API_URL` sem `API_KEY`; é esperado numa demo local.

4. `pnpm dev:dashboard` e `pnpm dev:demo-api`, cada um em um terminal.
5. Aquecer o modelo, para a 1ª resposta não pagar o carregamento: `ollama run qwen2.5:3b-instruct "ok"`.
6. **Recarregar o dashboard (F5)** depois de subir o backend e **antes** de rodar o `demo:uptime`: o dashboard só carrega a lista de monitores ao abrir a página.
7. **Reiniciar o backend** logo antes de apresentar. O cooldown dos alertas fica na memória: depois de um ensaio, as regras seguram novas notificações por 10–15 min. O `demo:alertas` avisa quando detecta isso.

## Roteiro (~3 min)

1. **Terminal 2:** `pnpm demo:uptime`. Corre sozinho por ~70 s enquanto o resto acontece.
2. **Terminal 1:** `pnpm demo:rasp`. Mostre a aba Segurança e clique no trace do bloqueio.
3. `pnpm demo:copiloto`. Mostre os blocos "Travado pelo Motor Causal" e "Redação".
4. `pnpm demo:alertas`. Mostre a aba Alertas: acionáveis × suprimidos.
5. Mostre a aba Uptime: a queda, o alerta e a recuperação já estão registrados.
6. `pnpm demo:apm`, se sobrar tempo ou se a banca pedir.

O `demo:copiloto` investiga o bloqueio mais recente. Para mostrar um trace específico, passe-o como argumento: `pnpm demo:copiloto <traceId>`.

## Configuração

| Variável | Padrão | Uso |
|---|---|---|
| `TRACEGUARD_API_URL` | `http://localhost:3001` | Backend |
| `DEMO_API_URL` | `http://localhost:4000` | Loja protegida pelo RASP (`demo:rasp`) |
| `API_KEY` ou `TRACEGUARD_API_KEY` | — | Necessária se o backend exigir chave |
| `DEMO_UPTIME_HOST` | `localhost` | Use `host.docker.internal` se o backend roda no Docker |
| `DEMO_UPTIME_PORT` | `4310` | Porta do serviço simulado do `demo:uptime` |

Os comandos leem o `.env` da raiz. Variáveis já definidas no terminal têm precedência.

## Problemas comuns

- **Aba Uptime mostra o monitor `api-parceiro` pausado e "Ativar" dá erro 404:** a lista de monitores da tela está desatualizada (o dashboard não a recarrega sozinho). Recarregue a página (F5). O `demo:uptime` reaproveita o mesmo monitor entre execuções, então depois de recarregar o botão funciona. Ele termina pausado de propósito; o monitor `demo-api health` original não é alterado.
- **`demo:uptime` avisa "alerta em cooldown":** o alerta desse monitor já disparou há menos de 15 min. Reinicie o backend e rode de novo.

- **"Backend inacessível" / "não está respondendo":** suba o serviço indicado na mensagem.
- **HTTP 401:** o backend exige chave. Defina `API_KEY` no `.env` com o mesmo valor do backend.
- **Backend não conecta no PostgreSQL** (`db=false` nos logs): um PostgreSQL instalado no Windows pode estar ocupando a porta 5432 antes do container. Pare o serviço local ou mapeie o container para outra porta e ajuste `DATABASE_URL`.
- **`demo:copiloto` sem a redação do LLM:** o backend foi iniciado sem as variáveis `AI_*` (veja o passo 3), ou o modelo demorou mais que `AI_TIMEOUT_MS`. Nesse caso o comando mostra o motivo.
- **`demo:uptime` esgota o tempo:** o backend não alcança o serviço simulado. Com o backend no Docker, use `DEMO_UPTIME_HOST=host.docker.internal`.
