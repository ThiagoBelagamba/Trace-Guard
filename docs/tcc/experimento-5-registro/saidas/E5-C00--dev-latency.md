## Experimento 5 — Copiloto Forense: latência, cache e limite (H5)

Configuração: E5-C00 · Execução exploratória do Copiloto Forense (conjunto dev)
Conjunto: dev · execução exploratória (sem veredito)
Ambiente: cpu=Intel(R) Core(TM) i5-10300H CPU @ 2.50GHz (8 núcleos) · ram=15.9 GB · so=Windows_NT 10.0.26200 · node=v24.11.1 · docker=Docker version 29.6.2, build dfc4efb · commit=a0405a54458026df3a703df47724ee17aed20519 · modelo=qwen2.5:7b-instruct · digest=não registrado
Início: 2026-11-13T01:55:46.997Z

### H5a — `synthesizeTraceInsight` em processo (10000 execuções por detail, 1000 de aquecimento)

| Detail | Cenário | p50 (ms) | p95 (ms) | p99 (ms) |
| --- | --- | --- | --- | --- |
| dev-S06-01 | S06 | 0,0021 | 0,0027 | 0,0054 |
| dev-S13-01 | S13 | 0,0037 | 0,0074 | 0,0229 |
| dev-S09-01 | S09 | 0,0026 | 0,0038 | 0,0083 |
| dev-S08-01 | S08 | 0,0023 | 0,0029 | 0,0039 |
| dev-S08-00 | S08 | 0,0030 | 0,0035 | 0,0060 |
| dev-S06-02 | S06 | 0,0020 | 0,0034 | 0,0067 |
| dev-S02-00 | S02 | 0,0039 | 0,0077 | 0,0195 |
| dev-S07-00 | S07 | 0,0048 | 0,0059 | 0,0171 |
| dev-S06-03 | S06 | 0,0020 | 0,0044 | 0,0068 |
| dev-S03-01 | S03 | 0,0033 | 0,0100 | 0,0265 |
| dev-S11-01 | S11 | 0,0020 | 0,0057 | 0,0086 |
| dev-S04-01 | S04 | 0,0037 | 0,0090 | 0,0261 |
| dev-S13-03 | S13 | 0,0043 | 0,0079 | 0,0185 |
| dev-S04-03 | S04 | 0,0040 | 0,0044 | 0,0076 |
| dev-S01-03 | S01 | 0,0032 | 0,0042 | 0,0070 |
| dev-S05-02 | S05 | 0,0022 | 0,0029 | 0,0057 |
| dev-S04-00 | S04 | 0,0026 | 0,0033 | 0,0065 |
| dev-S10-01 | S10 | 0,0015 | 0,0023 | 0,0030 |
| dev-S09-02 | S09 | 0,0024 | 0,0028 | 0,0035 |
| dev-S03-00 | S03 | 0,0026 | 0,0039 | 0,0058 |
| dev-S04-02 | S04 | 0,0024 | 0,0031 | 0,0034 |
| dev-S01-02 | S01 | 0,0023 | 0,0026 | 0,0030 |
| dev-S01-01 | S01 | 0,0023 | 0,0026 | 0,0035 |
| dev-S05-00 | S05 | 0,0019 | 0,0026 | 0,0035 |
| dev-S12-03 | S12 | 0,0014 | 0,0021 | 0,0024 |
| dev-S08-02 | S08 | 0,0025 | 0,0031 | 0,0046 |
| dev-S10-00 | S10 | 0,0016 | 0,0018 | 0,0028 |
| dev-S02-02 | S02 | 0,0024 | 0,0031 | 0,0171 |
| dev-S10-03 | S10 | 0,0014 | 0,0017 | 0,0021 |
| dev-S12-01 | S12 | 0,0020 | 0,0030 | 0,0050 |
| dev-S11-00 | S11 | 0,0018 | 0,0021 | 0,0028 |
| dev-S08-03 | S08 | 0,0027 | 0,0031 | 0,0065 |
| dev-S05-01 | S05 | 0,0022 | 0,0046 | 0,0061 |
| dev-S05-03 | S05 | 0,0021 | 0,0027 | 0,0031 |
| dev-S10-02 | S10 | 0,0014 | 0,0020 | 0,0023 |
| dev-S09-03 | S09 | 0,0021 | 0,0027 | 0,0031 |
| dev-S11-02 | S11 | 0,0015 | 0,0018 | 0,0025 |
| dev-S03-02 | S03 | 0,0027 | 0,0031 | 0,0038 |
| dev-S07-03 | S07 | 0,0020 | 0,0024 | 0,0028 |
| dev-S02-01 | S02 | 0,0028 | 0,0059 | 0,0249 |
| dev-S12-00 | S12 | 0,0025 | 0,0028 | 0,0091 |
| dev-S07-01 | S07 | 0,0027 | 0,0031 | 0,0184 |
| dev-S13-02 | S13 | 0,0037 | 0,0041 | 0,0102 |
| dev-S09-00 | S09 | 0,0030 | 0,0042 | 0,0191 |
| dev-S02-03 | S02 | 0,0035 | 0,0050 | 0,0246 |
| dev-S13-00 | S13 | 0,0025 | 0,0034 | 0,0044 |
| dev-S11-03 | S11 | 0,0012 | 0,0015 | 0,0019 |
| dev-S12-02 | S12 | 0,0016 | 0,0021 | 0,0025 |
| dev-S03-03 | S03 | 0,0025 | 0,0033 | 0,0067 |
| dev-S07-02 | S07 | 0,0017 | 0,0022 | 0,0026 |
| dev-S01-00 | S01 | 0,0023 | 0,0026 | 0,0034 |
| dev-S06-00 | S06 | 0,0014 | 0,0019 | 0,0023 |

Todos os details: p50 0,0024 ms · p95 0,0048 ms · p99 0,0095 ms.

### Resumo contra o critério

| Id | Medida | Resultado | Critério | Resultado do critério |
| --- | --- | --- | --- | --- |
| H5a | maior p95 entre os details | 0,0100 ms | < 1 ms | exploratório (sem veredito) |
| H5b | p95 do /insight sem LLM (agregado e pior trace) | 3,71 ms (pior 4,05 ms) | < 50 ms | exploratório (sem veredito) |
| H5c (i) | chamadas ao LLM em 20 aberturas do mesmo trace | 1 | 1 | exploratório (sem veredito) |
| H5c (ii) | chamadas / rate_limited em 40 traces distintos (0,2 s) | 30 / 10 | 30 / 10 em < 60 s | exploratório (sem veredito) |

### H5b — `GET /insight` sem LLM (200 requisições por trace)

| Cenário | Instância | Trace | p50 (ms) | p95 (ms) | p99 (ms) |
| --- | --- | --- | --- | --- | --- |
| S01 | dev-S01-01 | 604e726ca60be6bdb7c5f1d4110534a8 | 3,23 | 4,05 | 4,72 |
| S06 | dev-S06-00 | 9c20a6b1664fa4ad0a259afa4cb2c985 | 2,94 | 3,33 | 3,54 |
| S10 | dev-S10-03 | a2ab186bdb05072ffc33c3af534fa554 | 2,88 | 3,50 | 4,71 |

### H5c — cache e limite de custo (proxy contador → stub, valores padrão)

(i) origem das respostas: {"llm":20}
(ii) origem das respostas: {"llm":30,"fallback:rate_limited":10}

### H5d — latência com LLM

H5d não executada (LLM indisponível)

