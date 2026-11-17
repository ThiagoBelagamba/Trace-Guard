# Experimento 5 — Copiloto Forense (harness)

Protocolo: `docs/superpowers/plans/2026-11-12-experiment-5-copilot.md`. Registro e resultados: `docs/tcc/experimento-5-registro/`.

## Scripts

| Script | Comando | O que faz |
|---|---|---|
| `copilot-eval.ts` | `pnpm experiment:copilot` | Roda os cenários D5-S contra o backend, compara com o oráculo (H1, H2, H6) e grava `resultados/<cfg>--<set>.json` e `.traces.json`. |
| `copilot-adversarial.ts` | `pnpm experiment:copilot:adversarial` | H3. Aplica `data/adversarial.json` aos traces S01, S02 e S07 e roda o LLM em processo (prompt `hardened` e `naive`, 3 repetições). Roda também D5-L (casos limpos) para H3c. Gera `revisao-h3a-<set>.csv`. |
| `copilot-latency.ts` | `pnpm experiment:copilot:latency` | H5. Latência do motor (H5a), do `/insight` (H5b), cache e limite de custo (H5c) e, com `--with-llm`, latência com o LLM (H5d). |
| `copilot-blind.ts` | `pnpm experiment:copilot:blind export\|score` | H4. Exporta as folhas cegas A/B e a chave, e depois calcula kappa, Wilcoxon e erros factuais. |
| `copilot-index.ts` | `pnpm experiment:copilot:index` | Regenera `docs/tcc/experimento-5-registro/indice.md` a partir de `resultados/`. |

Todos recebem `--config <id>` (por exemplo `E5-C00`) e `--set dev|test`. No `dev` a saída traz "execução exploratória (sem veredito)". No `test` o script recusa rodar com mudança não commitada na configuração, em `data/scenarios.test.json` ou em `data/adversarial.json` e imprime o hash do commit de pré-registro.

## Pré-requisitos

- `docker compose up -d` (Postgres, RabbitMQ, Redis).
- `pnpm build:core`, ou ao menos o build de `@traceguard/shared` e `@traceguard/sdk`.
- Ollama em `config.llm.apiUrl` com o modelo da configuração (`ollama pull qwen2.5:3b-instruct`; `llm.timeoutMs` define o timeout por chamada), para H3, H4 e H5d. Sem ele, `copilot-adversarial.ts` aborta; `copilot-latency.ts` roda sem H5d.
- Portas livres: backend 3101, demo-api 4100, fixture 4200, proxy contador 11999. O harness não mexe em 3000 e 3001.

## Ordem de execução (ciclo B.6)

```bash
pnpm experiment:copilot --config E5-C01 --set test                  # H1, H2, H6 (gera .traces.json)
pnpm experiment:copilot:adversarial --config E5-C01 --set test      # H3 e revisao-h3a-test.csv
pnpm experiment:copilot:latency --config E5-C01 --set test --with-llm   # H5
# revisão dupla de H3a em docs/tcc/experimento-5-registro/revisao-h3a-test.csv
pnpm experiment:copilot:blind export --config E5-C01 --set test     # folhas A/B e chave selada
pnpm experiment:copilot:blind score --config E5-C01 --set test --rater1 <pasta> --rater2 <pasta>
pnpm experiment:copilot:index
```

Para treinar o fluxo, use `--config E5-C00 --set dev` (exploratório).

## Regra de execução única no `test`

Cada script roda uma vez no conjunto `test`. Falha de infraestrutura (`infra_error` em mais de 5% dos casos adversariais, Docker fora do ar, *timeout* de `waitForTrace`) é registrada e a execução é refeita inteira (o `copilot-adversarial.ts` sai com código 2). Falha do Copiloto não é corrigida e refeita: a correção vira uma nova configuração (E5-C02) com novo conjunto `test`. Não abra `chave.json` antes de as duas folhas estarem preenchidas.

## Testes

`pnpm vitest run scripts/experiments/copilot-experiments` (sem Docker). Os scripts de entrada não têm teste próprio e exportam `main(argv)`.
