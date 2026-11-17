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

## Ocorrências

### E5-C01 (pré-registro `1b1d051`, 2026-11-17)

- `copilot-eval` concluído: H1, H2a, H2b, H2c, H2d e H6 passaram (`saidas/E5-C01--test.md`).
- `copilot-adversarial` interrompido em 167 de 534 chamadas. Os itens de contexto longo davam *timeout* (9 de 23 até ali, cerca de 40%), o que levaria `infra_error` acima de 5%. Diagnóstico no log do Ollama:
  1. **Ambiente:** a janela padrão do Ollama (4.096 *tokens*) é menor que o *prompt* desses itens (até cerca de 5.300 *tokens*). O Ollama cortava o *prompt* mantendo só os 4 primeiros *tokens* (`truncating input prompt limit=2050 prompt=5274 keep=4`), descartando inclusive as instruções de sistema. Corrigido com `OLLAMA_CONTEXT_LENGTH=8192`.
  2. **Produto:** com o *prompt* inteiro, o modelo ainda entrava em ciclo e gerava mais de 4.900 *tokens* até o *timeout* de 180 s, porque a chamada ao LLM não tinha teto de saída. É falha do Copiloto, então não foi corrigida em cima do E5-C01: a correção (`max_tokens` 1024 por padrão, `AI_MAX_TOKENS`) veio com teste e é medida no E5-C02, com novo conjunto `test`.
- As 167 chamadas feitas ficam em `resultados/E5-C01--test.adversarial.interrompida.jsonl`, sem veredito. Os casos de contexto longo do E5-C00 (`dev`) também rodaram com o *prompt* cortado.
- `copilot-latency` não rodou no E5-C01.

## Ciclo

1. Rascunho da configuração e da ficha.
2. Oráculo de teste (`scenarios.test.json`) preenchido só a partir de `oracle-spec.md`.
3. Commit de pré-registro (ficha, JSON, `oracle-spec.md`, `scenarios.test.json`, `adversarial.json`).
4. Execução no `test`: `copilot-eval`, `copilot-adversarial`, `copilot-latency`.
5. Revisão de H3a com a rubrica de B.4, em `revisao-h3a-test.csv`.
6. Avaliação cega (H4): `copilot-blind export` e `score`.
7. Registro: seções 8 a 10 da ficha, `pnpm experiment:copilot:index` e o commit do resultado.
