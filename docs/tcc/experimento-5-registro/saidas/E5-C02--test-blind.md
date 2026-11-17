## Experimento 5 — Copiloto Forense: avaliação cega (H4) — exportação

> **Não abrir `chave.json` antes de as duas folhas estarem preenchidas por avaliador.**

Configuração: E5-C02 · conjunto: test · pré-registro: 57d703e95175e514ead4436324bbe81d8692c6a5
Itens sorteados de D5-L: 30 (semente `test-2026-11-17-c02:blind-sample`)

Cada avaliador recebe `folha-A.csv` e `folha-B.csv` e preenche, por linha: `correcao_factual` (0 ou 1),
`clareza` (1 a 5, inteiro) e `acionabilidade` (1 a 5, inteiro). Os avaliadores trabalham separados; cada um devolve uma pasta
com as duas folhas preenchidas. Depois: `pnpm experiment:copilot:blind score --config E5-C02 --set test --rater1 <pasta> --rater2 <pasta>`.

Arquivos: `avaliacao-cega/{folha-A.csv,folha-B.csv,chave.json}`
