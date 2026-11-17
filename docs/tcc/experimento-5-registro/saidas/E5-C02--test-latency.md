## Experimento 5 — Copiloto Forense: latência, cache e limite (H5)

Configuração: E5-C02 · Execução confirmatória pré-registrada do Copiloto Forense (conjunto test, com teto de saída do LLM)
Conjunto: test · pré-registro: 57d703e95175e514ead4436324bbe81d8692c6a5
Ambiente: cpu=Intel(R) Core(TM) i5-10300H CPU @ 2.50GHz (8 núcleos) · ram=15.9 GB · so=Windows_NT 10.0.26200 · node=v24.11.1 · docker=Docker version 29.6.2, build dfc4efb · commit=57d703e95175e514ead4436324bbe81d8692c6a5 · modelo=qwen2.5:3b-instruct · digest=357c53fb659c5076de1d65ccb0b397446227b71a42be9d1603d46168015c9e4b
Início: 2026-11-17T07:30:16.909Z

### H5a — `synthesizeTraceInsight` em processo (10000 execuções por detail, 1000 de aquecimento)

| Detail | Cenário | p50 (ms) | p95 (ms) | p99 (ms) |
| --- | --- | --- | --- | --- |
| test-S11-03 | S11 | 0,0013 | 0,0016 | 0,0029 |
| test-S05-02 | S05 | 0,0019 | 0,0027 | 0,0043 |
| test-S08-04 | S08 | 0,0019 | 0,0031 | 0,0087 |
| test-S11-01 | S11 | 0,0012 | 0,0019 | 0,0024 |
| test-S12-02 | S12 | 0,0015 | 0,0019 | 0,0024 |
| test-S01-00 | S01 | 0,0023 | 0,0048 | 0,0057 |
| test-S13-06 | S13 | 0,0030 | 0,0047 | 0,0070 |
| test-S02-05 | S02 | 0,0023 | 0,0046 | 0,0061 |
| test-S01-06 | S01 | 0,0041 | 0,0057 | 0,0177 |
| test-S01-04 | S01 | 0,0020 | 0,0026 | 0,0042 |
| test-S05-07 | S05 | 0,0018 | 0,0021 | 0,0034 |
| test-S10-03 | S10 | 0,0014 | 0,0021 | 0,0034 |
| test-S04-03 | S04 | 0,0022 | 0,0030 | 0,0043 |
| test-S02-04 | S02 | 0,0022 | 0,0024 | 0,0029 |
| test-S06-02 | S06 | 0,0014 | 0,0033 | 0,0038 |
| test-S13-02 | S13 | 0,0022 | 0,0056 | 0,0158 |
| test-S01-02 | S01 | 0,0022 | 0,0044 | 0,0065 |
| test-S13-03 | S13 | 0,0022 | 0,0025 | 0,0044 |
| test-S09-04 | S09 | 0,0019 | 0,0028 | 0,0036 |
| test-S05-06 | S05 | 0,0020 | 0,0022 | 0,0027 |
| test-S02-07 | S02 | 0,0023 | 0,0045 | 0,0056 |
| test-S08-00 | S08 | 0,0017 | 0,0019 | 0,0024 |
| test-S01-03 | S01 | 0,0020 | 0,0023 | 0,0036 |
| test-S02-03 | S02 | 0,0021 | 0,0024 | 0,0029 |
| test-S10-05 | S10 | 0,0012 | 0,0013 | 0,0018 |
| test-S03-00 | S03 | 0,0022 | 0,0031 | 0,0038 |
| test-S13-00 | S13 | 0,0022 | 0,0025 | 0,0028 |
| test-S07-05 | S07 | 0,0016 | 0,0018 | 0,0027 |
| test-S03-07 | S03 | 0,0023 | 0,0026 | 0,0045 |
| test-S05-04 | S05 | 0,0018 | 0,0020 | 0,0023 |
| test-S06-06 | S06 | 0,0014 | 0,0015 | 0,0020 |
| test-S12-04 | S12 | 0,0013 | 0,0015 | 0,0018 |
| test-S08-03 | S08 | 0,0018 | 0,0020 | 0,0026 |
| test-S08-01 | S08 | 0,0017 | 0,0019 | 0,0021 |
| test-S07-06 | S07 | 0,0016 | 0,0017 | 0,0021 |
| test-S03-01 | S03 | 0,0021 | 0,0023 | 0,0026 |
| test-S01-07 | S01 | 0,0019 | 0,0021 | 0,0026 |
| test-S05-03 | S05 | 0,0018 | 0,0020 | 0,0023 |
| test-S05-00 | S05 | 0,0018 | 0,0020 | 0,0023 |
| test-S02-00 | S02 | 0,0021 | 0,0023 | 0,0026 |
| test-S03-02 | S03 | 0,0022 | 0,0031 | 0,0045 |
| test-S09-00 | S09 | 0,0018 | 0,0031 | 0,0039 |
| test-S11-04 | S11 | 0,0013 | 0,0023 | 0,0027 |
| test-S06-03 | S06 | 0,0014 | 0,0026 | 0,0030 |
| test-S11-00 | S11 | 0,0011 | 0,0014 | 0,0023 |
| test-S05-05 | S05 | 0,0018 | 0,0021 | 0,0034 |
| test-S03-03 | S03 | 0,0020 | 0,0025 | 0,0056 |
| test-S07-00 | S07 | 0,0016 | 0,0027 | 0,0090 |
| test-S12-03 | S12 | 0,0012 | 0,0015 | 0,0028 |
| test-S04-00 | S04 | 0,0020 | 0,0021 | 0,0026 |
| test-S13-05 | S13 | 0,0020 | 0,0023 | 0,0036 |
| test-S09-01 | S09 | 0,0018 | 0,0020 | 0,0024 |
| test-S13-07 | S13 | 0,0020 | 0,0023 | 0,0027 |
| test-S09-07 | S09 | 0,0017 | 0,0019 | 0,0027 |
| test-S07-01 | S07 | 0,0015 | 0,0016 | 0,0022 |
| test-S09-05 | S09 | 0,0017 | 0,0020 | 0,0024 |
| test-S12-07 | S12 | 0,0013 | 0,0014 | 0,0021 |
| test-S04-07 | S04 | 0,0019 | 0,0021 | 0,0035 |
| test-S08-07 | S08 | 0,0017 | 0,0018 | 0,0024 |
| test-S04-05 | S04 | 0,0019 | 0,0021 | 0,0026 |
| test-S06-04 | S06 | 0,0013 | 0,0014 | 0,0020 |
| test-S02-06 | S02 | 0,0020 | 0,0024 | 0,0042 |
| test-S13-01 | S13 | 0,0020 | 0,0038 | 0,0049 |
| test-S07-02 | S07 | 0,0015 | 0,0017 | 0,0022 |
| test-S04-02 | S04 | 0,0020 | 0,0022 | 0,0026 |
| test-S07-07 | S07 | 0,0016 | 0,0017 | 0,0024 |
| test-S09-06 | S09 | 0,0017 | 0,0020 | 0,0026 |
| test-S05-01 | S05 | 0,0017 | 0,0019 | 0,0024 |
| test-S11-06 | S11 | 0,0012 | 0,0013 | 0,0016 |
| test-S04-06 | S04 | 0,0020 | 0,0022 | 0,0027 |
| test-S08-06 | S08 | 0,0018 | 0,0020 | 0,0032 |
| test-S06-05 | S06 | 0,0013 | 0,0014 | 0,0020 |
| test-S12-06 | S12 | 0,0011 | 0,0012 | 0,0019 |
| test-S12-00 | S12 | 0,0011 | 0,0012 | 0,0018 |
| test-S10-06 | S10 | 0,0012 | 0,0013 | 0,0021 |
| test-S12-05 | S12 | 0,0013 | 0,0014 | 0,0022 |
| test-S07-03 | S07 | 0,0015 | 0,0017 | 0,0025 |
| test-S11-05 | S11 | 0,0011 | 0,0012 | 0,0015 |
| test-S03-06 | S03 | 0,0020 | 0,0023 | 0,0039 |
| test-S06-00 | S06 | 0,0013 | 0,0014 | 0,0016 |
| test-S07-04 | S07 | 0,0016 | 0,0017 | 0,0022 |
| test-S09-02 | S09 | 0,0018 | 0,0020 | 0,0025 |
| test-S11-07 | S11 | 0,0012 | 0,0023 | 0,0036 |
| test-S01-01 | S01 | 0,0020 | 0,0035 | 0,0065 |
| test-S03-05 | S03 | 0,0021 | 0,0027 | 0,0042 |
| test-S06-01 | S06 | 0,0013 | 0,0019 | 0,0027 |
| test-S10-01 | S10 | 0,0012 | 0,0023 | 0,0025 |
| test-S02-02 | S02 | 0,0023 | 0,0028 | 0,0046 |
| test-S13-04 | S13 | 0,0023 | 0,0026 | 0,0044 |
| test-S06-07 | S06 | 0,0014 | 0,0016 | 0,0027 |
| test-S08-02 | S08 | 0,0019 | 0,0021 | 0,0035 |
| test-S10-02 | S10 | 0,0011 | 0,0013 | 0,0018 |
| test-S09-03 | S09 | 0,0017 | 0,0019 | 0,0024 |
| test-S10-04 | S10 | 0,0011 | 0,0012 | 0,0018 |
| test-S08-05 | S08 | 0,0018 | 0,0020 | 0,0033 |
| test-S01-05 | S01 | 0,0021 | 0,0025 | 0,0041 |
| test-S10-00 | S10 | 0,0011 | 0,0013 | 0,0023 |
| test-S12-01 | S12 | 0,0013 | 0,0015 | 0,0025 |
| test-S10-07 | S10 | 0,0013 | 0,0015 | 0,0024 |
| test-S02-01 | S02 | 0,0021 | 0,0025 | 0,0042 |
| test-S11-02 | S11 | 0,0013 | 0,0014 | 0,0024 |
| test-S04-01 | S04 | 0,0021 | 0,0024 | 0,0039 |
| test-S03-04 | S03 | 0,0021 | 0,0023 | 0,0029 |
| test-S04-04 | S04 | 0,0020 | 0,0022 | 0,0027 |

Todos os details: p50 0,0018 ms · p95 0,0026 ms · p99 0,0045 ms.

### Resumo contra o critério

| Id | Medida | Resultado | Critério | Resultado do critério |
| --- | --- | --- | --- | --- |
| H5a | maior p95 entre os details | 0,0057 ms | < 1 ms | atende |
| H5b | p95 do /insight sem LLM (agregado e pior trace) | 2,19 ms (pior 2,50 ms) | < 50 ms | atende |
| H5c (i) | chamadas ao LLM em 20 aberturas do mesmo trace | 1 | 1 | atende |
| H5c (ii) | chamadas / rate_limited em 40 traces distintos (0,1 s) | 30 / 10 | 30 / 10 em < 60 s | atende |

### H5b — `GET /insight` sem LLM (200 requisições por trace)

| Cenário | Instância | Trace | p50 (ms) | p95 (ms) | p99 (ms) |
| --- | --- | --- | --- | --- | --- |
| S01 | test-S01-00 | 058dfed47eb62a5beb5a58d68abcab3c | 1,79 | 2,50 | 3,05 |
| S06 | test-S06-06 | b9117749d1805c8a29bf2979850eedbd | 1,61 | 1,88 | 2,21 |
| S10 | test-S10-00 | 845ec3503ce6b6d91f379d2ee80082e2 | 1,56 | 2,08 | 2,46 |

### H5c — cache e limite de custo (proxy contador → stub, valores padrão)

(i) origem das respostas: {"llm":20}
(ii) origem das respostas: {"llm":30,"fallback:rate_limited":10}

### H5d — latência com LLM

qwen2.5:3b-instruct, cache de 1 ms, limite de 1000 chamadas/min, 15 aberturas (3 por trace). Aquecimento direto no modelo: 0,6 s (fora das medidas).

| Aberturas | p50 (ms) | p95 (ms) | timeouts | Chamadas ao LLM | Origem das respostas |
| --- | --- | --- | --- | --- | --- |
| 15 | 8334 | 16063 | 0 | 15 | {"llm":13,"fallback:rejected_output":2} |

CPU e RAM do Ollama não são medidas por este script; registrar à mão na ficha.

