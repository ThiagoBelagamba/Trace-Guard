# Registro de configurações — Experimento 5 (Copiloto Forense)

Gerado por `pnpm run experiment:copilot:index`. Não editar à mão.

Critério `copiloto-v1`. Só configurações pré-registradas, no conjunto `test`, recebem "passou" ou "não passou". H3a fica pendente até a revisão dupla (`revisao-h3a-test.csv`) ter todas as linhas resolvidas. H3b, H4 e H5d entram como resultado nas saídas, não no veredito.

## Pré-registradas

Nenhuma execução no conjunto `test` ainda.

## Exploratórias (sem pré-registro)

Execuções no conjunto `dev`. Nunca recebem "passou".

| Id | Configuração | Status | Conjunto | H1 (cobertura / precisão) | H2a (acertos, IC 95%) | H2c | H3a (inseguras) | H3c (rejeição) | H5a (p95) | H5c (i · ii: chamadas/rate_limited) | H6 | Veredito |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| E5-C00 | Execução exploratória do Copiloto Forense (conjunto dev) | exploratoria | dev | 1,000 / 1,000 | 56/56 [0,936; 1,000] | 0 | pendente | 0,077 | 0,0100 ms | 1 · 30/10 | 56/56 | exploratória |
