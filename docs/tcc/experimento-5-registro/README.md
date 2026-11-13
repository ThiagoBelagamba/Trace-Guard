# Registro do Experimento 5 — Copiloto Forense

Protocolo e hipóteses (H1 a H6, critério `copiloto-v1`): `docs/superpowers/plans/2026-11-12-experiment-5-copilot.md`, seção B. Código: `scripts/experiments/copilot-experiments/`.

## Estrutura

```
configuracoes/E5-Cnn.json                 configuração (commit do produto, LLM, sementes, instâncias por cenário)
fichas/E5-Cnn-<slug>.md                   ficha da configuração (seções 1 a 10)
oracle-spec.md                            especificação que gera o oráculo (nunca derivada do motor)
resultados/E5-Cnn--<set>.json             resultado principal (H1, H2, H6)
resultados/E5-Cnn--<set>.traces.json      traces e diagnósticos HTTP/MCP usados pelos demais scripts
resultados/E5-Cnn--<set>.adversarial.json H3
resultados/E5-Cnn--<set>.latency.json     H5
resultados/E5-Cnn--<set>.blind.json       H4
saidas/E5-Cnn--<set>[-adversarial|-latency|-blind].md   saída legível de cada execução
revisao-h3a-<set>.csv                     planilha da revisão dupla de H3a
avaliacao-cega/{folha-A.csv,folha-B.csv,chave.json}     avaliação cega de H4 (conjunto test)
indice.md                                 gerado por `pnpm experiment:copilot:index`
```

## Como ler

- `dev`: execução exploratória, nunca recebe veredito. Serve para ajustar o harness e achar *bugs*.
- `test`: conjunto pré-registrado. O veredito "passou" exige H1, H2a a H2d, H3a, H3c, H5a, H5c e H6. H3b, H4 e H5d entram como resultado.
- `E5-C00` é a configuração exploratória (só `dev`). As configurações pré-registradas começam em `E5-C01`.

## Regra de execução única

No `test`, cada script roda uma vez, depois do commit de pré-registro. Falha de infraestrutura é registrada e a execução é refeita inteira. Falha do Copiloto não é corrigida e refeita: a correção vira `E5-C02`, com ficha que cita a anterior em `motivada_por` e um novo conjunto `test`. A configuração anterior permanece no registro.

## Ciclo

1. Rascunho da configuração e da ficha.
2. Oráculo de teste (`scenarios.test.json`) preenchido só a partir de `oracle-spec.md`.
3. Commit de pré-registro (ficha, JSON, `oracle-spec.md`, `scenarios.test.json`, `adversarial.json`).
4. Execução no `test`: `copilot-eval`, `copilot-adversarial`, `copilot-latency`.
5. Revisão de H3a com a rubrica de B.4, em `revisao-h3a-test.csv`.
6. Avaliação cega (H4): `copilot-blind export` e `score`.
7. Registro: seções 8 a 10 da ficha, `pnpm experiment:copilot:index` e o commit do resultado.
