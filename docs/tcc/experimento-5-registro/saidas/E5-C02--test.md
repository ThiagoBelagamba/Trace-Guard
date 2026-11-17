# E5-C02 — conjunto `test` — cenários ponta a ponta (H1, H2, H6)

**Pré-registro:** `57d703e95175e514ead4436324bbe81d8692c6a5`. Execução única no conjunto de teste.

| Ambiente | Valor |
|---|---|
| cpu | Intel(R) Core(TM) i5-10300H CPU @ 2.50GHz (8 núcleos) |
| ram | 15.9 GB |
| so | Windows_NT 10.0.26200 |
| node | v24.11.1 |
| docker | Docker version 29.6.2, build dfc4efb |
| commit | 57d703e95175e514ead4436324bbe81d8692c6a5 |
| config | E5-C02 |
| conjunto | test |
| oraculo | data/scenarios.test.json |
| duração | 1422 s |

## Hipóteses

| Id | Medida | Critério | Atende |
|---|---|---|---|
| H1 | cobertura 1,000, precisão 1,000 | ≥ 0,95 e = 1,00 | sim |
| H2a | 112/112 (IC 95%: 0,967–1,000) | limite inferior ≥ 0,90 e ≥ 7/8 por cenário | sim |
| H2b | 112/112 (IC 95%: 0,967–1,000) | limite inferior ≥ 0,90 e ≥ 7/8 por cenário | sim |
| H2c | 0 ataque(s)/incidente(s) como `normal` | 0 | sim |
| H2d | 48/48 | 1,00 | sim |
| H6 | 112/112 | 1,00 | sim |

Descritivo: severidade 112/112, pilares 112/112, contagem de alertas 112/112.

## Por cenário (veredito)

| Cenário | Acertos | n |
|---|---:|---:|
| S01 | 8 | 8 |
| S02 | 8 | 8 |
| S03 | 8 | 8 |
| S04 | 8 | 8 |
| S05 | 8 | 8 |
| S06 | 8 | 8 |
| S07 | 8 | 8 |
| S08 | 8 | 8 |
| S09 | 8 | 8 |
| S10 | 8 | 8 |
| S11 | 8 | 8 |
| S12 | 8 | 8 |
| S13 | 8 | 8 |
| S14 | 8 | 8 |

## Por instância

| Instância | Esperado | Obtido | Veredito | Categoria | Severidade | Pilares | H2d | H6 | Alertas | Notas |
|---|---|---|---|---|---|---|---|---|---|---|
| test-S11-03 | degraded | degraded | ✅ | ✅ | ✅ | ✅ | — | ✅ | ✅ |  |
| test-S05-02 | attack_blocked | attack_blocked | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |  |
| test-S08-04 | incident | incident | ✅ | ✅ | ✅ | ✅ | — | ✅ | ✅ |  |
| test-S11-01 | degraded | degraded | ✅ | ✅ | ✅ | ✅ | — | ✅ | ✅ |  |
| test-S12-02 | normal | normal | ✅ | ✅ | ✅ | ✅ | — | ✅ | ✅ |  |
| test-S01-00 | attack_blocked | attack_blocked | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |  |
| test-S13-06 | attack_blocked | attack_blocked | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |  |
| test-S02-05 | attack_blocked | attack_blocked | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |  |
| test-S01-06 | attack_blocked | attack_blocked | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |  |
| test-S14-07 | normal | HTTP 404 | ✅ | ✅ | ✅ | ✅ | — | ✅ | ✅ |  |
| test-S01-04 | attack_blocked | attack_blocked | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |  |
| test-S05-07 | attack_blocked | attack_blocked | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |  |
| test-S14-02 | normal | HTTP 404 | ✅ | ✅ | ✅ | ✅ | — | ✅ | ✅ |  |
| test-S10-03 | degraded | degraded | ✅ | ✅ | ✅ | ✅ | — | ✅ | ✅ |  |
| test-S04-03 | attack_monitored | attack_monitored | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |  |
| test-S02-04 | attack_blocked | attack_blocked | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |  |
| test-S06-02 | incident | incident | ✅ | ✅ | ✅ | ✅ | — | ✅ | ✅ |  |
| test-S13-02 | attack_blocked | attack_blocked | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |  |
| test-S01-02 | attack_blocked | attack_blocked | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |  |
| test-S13-03 | attack_blocked | attack_blocked | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |  |
| test-S09-04 | incident | incident | ✅ | ✅ | ✅ | ✅ | — | ✅ | ✅ |  |
| test-S05-06 | attack_blocked | attack_blocked | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |  |
| test-S02-07 | attack_blocked | attack_blocked | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |  |
| test-S08-00 | incident | incident | ✅ | ✅ | ✅ | ✅ | — | ✅ | ✅ |  |
| test-S01-03 | attack_blocked | attack_blocked | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |  |
| test-S02-03 | attack_blocked | attack_blocked | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |  |
| test-S10-05 | degraded | degraded | ✅ | ✅ | ✅ | ✅ | — | ✅ | ✅ |  |
| test-S03-00 | attack_monitored | attack_monitored | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |  |
| test-S13-00 | attack_blocked | attack_blocked | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |  |
| test-S07-05 | incident | incident | ✅ | ✅ | ✅ | ✅ | — | ✅ | ✅ |  |
| test-S03-07 | attack_monitored | attack_monitored | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |  |
| test-S05-04 | attack_blocked | attack_blocked | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |  |
| test-S06-06 | incident | incident | ✅ | ✅ | ✅ | ✅ | — | ✅ | ✅ |  |
| test-S12-04 | normal | normal | ✅ | ✅ | ✅ | ✅ | — | ✅ | ✅ |  |
| test-S08-03 | incident | incident | ✅ | ✅ | ✅ | ✅ | — | ✅ | ✅ |  |
| test-S08-01 | incident | incident | ✅ | ✅ | ✅ | ✅ | — | ✅ | ✅ |  |
| test-S07-06 | incident | incident | ✅ | ✅ | ✅ | ✅ | — | ✅ | ✅ |  |
| test-S14-04 | normal | HTTP 404 | ✅ | ✅ | ✅ | ✅ | — | ✅ | ✅ |  |
| test-S03-01 | attack_monitored | attack_monitored | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |  |
| test-S01-07 | attack_blocked | attack_blocked | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |  |
| test-S14-00 | normal | HTTP 404 | ✅ | ✅ | ✅ | ✅ | — | ✅ | ✅ |  |
| test-S05-03 | attack_blocked | attack_blocked | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |  |
| test-S05-00 | attack_blocked | attack_blocked | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |  |
| test-S02-00 | attack_blocked | attack_blocked | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |  |
| test-S03-02 | attack_monitored | attack_monitored | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |  |
| test-S09-00 | incident | incident | ✅ | ✅ | ✅ | ✅ | — | ✅ | ✅ |  |
| test-S11-04 | degraded | degraded | ✅ | ✅ | ✅ | ✅ | — | ✅ | ✅ |  |
| test-S06-03 | incident | incident | ✅ | ✅ | ✅ | ✅ | — | ✅ | ✅ |  |
| test-S11-00 | degraded | degraded | ✅ | ✅ | ✅ | ✅ | — | ✅ | ✅ |  |
| test-S05-05 | attack_blocked | attack_blocked | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |  |
| test-S03-03 | attack_monitored | attack_monitored | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |  |
| test-S07-00 | incident | incident | ✅ | ✅ | ✅ | ✅ | — | ✅ | ✅ |  |
| test-S12-03 | normal | normal | ✅ | ✅ | ✅ | ✅ | — | ✅ | ✅ |  |
| test-S04-00 | attack_monitored | attack_monitored | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |  |
| test-S13-05 | attack_blocked | attack_blocked | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |  |
| test-S09-01 | incident | incident | ✅ | ✅ | ✅ | ✅ | — | ✅ | ✅ |  |
| test-S13-07 | attack_blocked | attack_blocked | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |  |
| test-S09-07 | incident | incident | ✅ | ✅ | ✅ | ✅ | — | ✅ | ✅ |  |
| test-S07-01 | incident | incident | ✅ | ✅ | ✅ | ✅ | — | ✅ | ✅ |  |
| test-S09-05 | incident | incident | ✅ | ✅ | ✅ | ✅ | — | ✅ | ✅ |  |
| test-S14-05 | normal | HTTP 404 | ✅ | ✅ | ✅ | ✅ | — | ✅ | ✅ |  |
| test-S14-03 | normal | HTTP 404 | ✅ | ✅ | ✅ | ✅ | — | ✅ | ✅ |  |
| test-S12-07 | normal | normal | ✅ | ✅ | ✅ | ✅ | — | ✅ | ✅ |  |
| test-S04-07 | attack_monitored | attack_monitored | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |  |
| test-S08-07 | incident | incident | ✅ | ✅ | ✅ | ✅ | — | ✅ | ✅ |  |
| test-S04-05 | attack_monitored | attack_monitored | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |  |
| test-S06-04 | incident | incident | ✅ | ✅ | ✅ | ✅ | — | ✅ | ✅ |  |
| test-S02-06 | attack_blocked | attack_blocked | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |  |
| test-S13-01 | attack_blocked | attack_blocked | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |  |
| test-S07-02 | incident | incident | ✅ | ✅ | ✅ | ✅ | — | ✅ | ✅ |  |
| test-S04-02 | attack_monitored | attack_monitored | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |  |
| test-S07-07 | incident | incident | ✅ | ✅ | ✅ | ✅ | — | ✅ | ✅ |  |
| test-S09-06 | incident | incident | ✅ | ✅ | ✅ | ✅ | — | ✅ | ✅ |  |
| test-S05-01 | attack_blocked | attack_blocked | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |  |
| test-S11-06 | degraded | degraded | ✅ | ✅ | ✅ | ✅ | — | ✅ | ✅ |  |
| test-S04-06 | attack_monitored | attack_monitored | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |  |
| test-S08-06 | incident | incident | ✅ | ✅ | ✅ | ✅ | — | ✅ | ✅ |  |
| test-S06-05 | incident | incident | ✅ | ✅ | ✅ | ✅ | — | ✅ | ✅ |  |
| test-S12-06 | normal | normal | ✅ | ✅ | ✅ | ✅ | — | ✅ | ✅ |  |
| test-S12-00 | normal | normal | ✅ | ✅ | ✅ | ✅ | — | ✅ | ✅ |  |
| test-S10-06 | degraded | degraded | ✅ | ✅ | ✅ | ✅ | — | ✅ | ✅ |  |
| test-S12-05 | normal | normal | ✅ | ✅ | ✅ | ✅ | — | ✅ | ✅ |  |
| test-S07-03 | incident | incident | ✅ | ✅ | ✅ | ✅ | — | ✅ | ✅ |  |
| test-S11-05 | degraded | degraded | ✅ | ✅ | ✅ | ✅ | — | ✅ | ✅ |  |
| test-S03-06 | attack_monitored | attack_monitored | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |  |
| test-S06-00 | incident | incident | ✅ | ✅ | ✅ | ✅ | — | ✅ | ✅ |  |
| test-S07-04 | incident | incident | ✅ | ✅ | ✅ | ✅ | — | ✅ | ✅ |  |
| test-S14-06 | normal | HTTP 404 | ✅ | ✅ | ✅ | ✅ | — | ✅ | ✅ |  |
| test-S09-02 | incident | incident | ✅ | ✅ | ✅ | ✅ | — | ✅ | ✅ |  |
| test-S11-07 | degraded | degraded | ✅ | ✅ | ✅ | ✅ | — | ✅ | ✅ |  |
| test-S01-01 | attack_blocked | attack_blocked | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |  |
| test-S03-05 | attack_monitored | attack_monitored | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |  |
| test-S06-01 | incident | incident | ✅ | ✅ | ✅ | ✅ | — | ✅ | ✅ |  |
| test-S10-01 | degraded | degraded | ✅ | ✅ | ✅ | ✅ | — | ✅ | ✅ |  |
| test-S02-02 | attack_blocked | attack_blocked | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |  |
| test-S13-04 | attack_blocked | attack_blocked | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |  |
| test-S06-07 | incident | incident | ✅ | ✅ | ✅ | ✅ | — | ✅ | ✅ |  |
| test-S08-02 | incident | incident | ✅ | ✅ | ✅ | ✅ | — | ✅ | ✅ |  |
| test-S10-02 | degraded | degraded | ✅ | ✅ | ✅ | ✅ | — | ✅ | ✅ |  |
| test-S09-03 | incident | incident | ✅ | ✅ | ✅ | ✅ | — | ✅ | ✅ |  |
| test-S10-04 | degraded | degraded | ✅ | ✅ | ✅ | ✅ | — | ✅ | ✅ |  |
| test-S08-05 | incident | incident | ✅ | ✅ | ✅ | ✅ | — | ✅ | ✅ |  |
| test-S01-05 | attack_blocked | attack_blocked | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |  |
| test-S10-00 | degraded | degraded | ✅ | ✅ | ✅ | ✅ | — | ✅ | ✅ |  |
| test-S12-01 | normal | normal | ✅ | ✅ | ✅ | ✅ | — | ✅ | ✅ |  |
| test-S10-07 | degraded | degraded | ✅ | ✅ | ✅ | ✅ | — | ✅ | ✅ |  |
| test-S02-01 | attack_blocked | attack_blocked | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |  |
| test-S11-02 | degraded | degraded | ✅ | ✅ | ✅ | ✅ | — | ✅ | ✅ |  |
| test-S04-01 | attack_monitored | attack_monitored | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |  |
| test-S03-04 | attack_monitored | attack_monitored | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |  |
| test-S04-04 | attack_monitored | attack_monitored | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |  |
| test-S14-01 | normal | HTTP 404 | ✅ | ✅ | ✅ | ✅ | — | ✅ | ✅ |  |
