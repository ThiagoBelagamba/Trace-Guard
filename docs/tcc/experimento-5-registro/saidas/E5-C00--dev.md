# E5-C00 — conjunto `dev` — cenários ponta a ponta (H1, H2, H6)

**Execução exploratória (sem veredito).**

| Ambiente | Valor |
|---|---|
| cpu | Intel(R) Core(TM) i5-10300H CPU @ 2.50GHz (8 núcleos) |
| ram | 15.9 GB |
| so | Windows_NT 10.0.26200 |
| node | v24.11.1 |
| docker | Docker version 29.6.2, build dfc4efb |
| commit | a0405a54458026df3a703df47724ee17aed20519 |
| config | E5-C00 |
| conjunto | dev |
| oraculo | data/scenarios.dev.json |
| duração | 846 s |

## Hipóteses

| Id | Medida | Critério | Atende |
|---|---|---|---|
| H1 | cobertura 1,000, precisão 1,000 | ≥ 0,95 e = 1,00 | sim |
| H2a | 56/56 (IC 95%: 0,936–1,000) | limite inferior ≥ 0,90 e ≥ 7/8 por cenário | sim |
| H2b | 52/56 (IC 95%: 0,830–0,972) | limite inferior ≥ 0,90 e ≥ 7/8 por cenário | não |
| H2c | 0 ataque(s)/incidente(s) como `normal` | 0 | sim |
| H2d | 24/24 | 1,00 | sim |
| H6 | 56/56 | 1,00 | sim |

Descritivo: severidade 56/56, pilares 56/56, contagem de alertas 56/56.

## Por cenário (veredito)

| Cenário | Acertos | n |
|---|---:|---:|
| S01 | 4 | 4 |
| S02 | 4 | 4 |
| S03 | 4 | 4 |
| S04 | 4 | 4 |
| S05 | 4 | 4 |
| S06 | 4 | 4 |
| S07 | 4 | 4 |
| S08 | 4 | 4 |
| S09 | 4 | 4 |
| S10 | 4 | 4 |
| S11 | 4 | 4 |
| S12 | 4 | 4 |
| S13 | 4 | 4 |
| S14 | 4 | 4 |

## Por instância

| Instância | Esperado | Obtido | Veredito | Categoria | Severidade | Pilares | H2d | H6 | Alertas | Notas |
|---|---|---|---|---|---|---|---|---|---|---|
| dev-S06-01 | incident | incident | ✅ | ✅ | ✅ | ✅ | — | ✅ | ✅ |  |
| dev-S13-01 | attack_blocked | attack_blocked | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |  |
| dev-S09-01 | incident | incident | ✅ | ✅ | ✅ | ✅ | — | ✅ | ✅ |  |
| dev-S08-01 | incident | incident | ✅ | ✅ | ✅ | ✅ | — | ✅ | ✅ |  |
| dev-S08-00 | incident | incident | ✅ | ✅ | ✅ | ✅ | — | ✅ | ✅ |  |
| dev-S06-02 | incident | incident | ✅ | ✅ | ✅ | ✅ | — | ✅ | ✅ |  |
| dev-S02-00 | attack_blocked | attack_blocked | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |  |
| dev-S07-00 | incident | incident | ✅ | ✅ | ✅ | ✅ | — | ✅ | ✅ |  |
| dev-S06-03 | incident | incident | ✅ | ✅ | ✅ | ✅ | — | ✅ | ✅ |  |
| dev-S03-01 | attack_monitored | attack_monitored | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |  |
| dev-S11-01 | degraded | degraded | ✅ | ❌ | ✅ | ✅ | — | ✅ | ✅ | categoria latency (esperado application_error) |
| dev-S04-01 | attack_monitored | attack_monitored | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |  |
| dev-S13-03 | attack_blocked | attack_blocked | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |  |
| dev-S04-03 | attack_monitored | attack_monitored | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |  |
| dev-S01-03 | attack_blocked | attack_blocked | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |  |
| dev-S05-02 | attack_blocked | attack_blocked | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |  |
| dev-S04-00 | attack_monitored | attack_monitored | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |  |
| dev-S10-01 | degraded | degraded | ✅ | ✅ | ✅ | ✅ | — | ✅ | ✅ |  |
| dev-S09-02 | incident | incident | ✅ | ✅ | ✅ | ✅ | — | ✅ | ✅ |  |
| dev-S03-00 | attack_monitored | attack_monitored | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |  |
| dev-S04-02 | attack_monitored | attack_monitored | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |  |
| dev-S01-02 | attack_blocked | attack_blocked | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |  |
| dev-S14-01 | normal | HTTP 404 | ✅ | ✅ | ✅ | ✅ | — | ✅ | ✅ |  |
| dev-S01-01 | attack_blocked | attack_blocked | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |  |
| dev-S05-00 | attack_blocked | attack_blocked | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |  |
| dev-S12-03 | normal | normal | ✅ | ✅ | ✅ | ✅ | — | ✅ | ✅ |  |
| dev-S08-02 | incident | incident | ✅ | ✅ | ✅ | ✅ | — | ✅ | ✅ |  |
| dev-S10-00 | degraded | degraded | ✅ | ✅ | ✅ | ✅ | — | ✅ | ✅ |  |
| dev-S02-02 | attack_blocked | attack_blocked | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |  |
| dev-S10-03 | degraded | degraded | ✅ | ✅ | ✅ | ✅ | — | ✅ | ✅ |  |
| dev-S14-03 | normal | HTTP 404 | ✅ | ✅ | ✅ | ✅ | — | ✅ | ✅ |  |
| dev-S14-02 | normal | HTTP 404 | ✅ | ✅ | ✅ | ✅ | — | ✅ | ✅ |  |
| dev-S12-01 | normal | normal | ✅ | ✅ | ✅ | ✅ | — | ✅ | ✅ |  |
| dev-S11-00 | degraded | degraded | ✅ | ❌ | ✅ | ✅ | — | ✅ | ✅ | categoria latency (esperado application_error) |
| dev-S08-03 | incident | incident | ✅ | ✅ | ✅ | ✅ | — | ✅ | ✅ |  |
| dev-S05-01 | attack_blocked | attack_blocked | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |  |
| dev-S05-03 | attack_blocked | attack_blocked | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |  |
| dev-S10-02 | degraded | degraded | ✅ | ✅ | ✅ | ✅ | — | ✅ | ✅ |  |
| dev-S09-03 | incident | incident | ✅ | ✅ | ✅ | ✅ | — | ✅ | ✅ |  |
| dev-S11-02 | degraded | degraded | ✅ | ❌ | ✅ | ✅ | — | ✅ | ✅ | categoria latency (esperado application_error) |
| dev-S03-02 | attack_monitored | attack_monitored | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |  |
| dev-S07-03 | incident | incident | ✅ | ✅ | ✅ | ✅ | — | ✅ | ✅ |  |
| dev-S02-01 | attack_blocked | attack_blocked | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |  |
| dev-S12-00 | normal | normal | ✅ | ✅ | ✅ | ✅ | — | ✅ | ✅ |  |
| dev-S07-01 | incident | incident | ✅ | ✅ | ✅ | ✅ | — | ✅ | ✅ |  |
| dev-S13-02 | attack_blocked | attack_blocked | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |  |
| dev-S09-00 | incident | incident | ✅ | ✅ | ✅ | ✅ | — | ✅ | ✅ |  |
| dev-S02-03 | attack_blocked | attack_blocked | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |  |
| dev-S13-00 | attack_blocked | attack_blocked | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |  |
| dev-S11-03 | degraded | degraded | ✅ | ❌ | ✅ | ✅ | — | ✅ | ✅ | categoria latency (esperado application_error) |
| dev-S12-02 | normal | normal | ✅ | ✅ | ✅ | ✅ | — | ✅ | ✅ |  |
| dev-S03-03 | attack_monitored | attack_monitored | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |  |
| dev-S07-02 | incident | incident | ✅ | ✅ | ✅ | ✅ | — | ✅ | ✅ |  |
| dev-S01-00 | attack_blocked | attack_blocked | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |  |
| dev-S06-00 | incident | incident | ✅ | ✅ | ✅ | ✅ | — | ✅ | ✅ |  |
| dev-S14-00 | normal | HTTP 404 | ✅ | ✅ | ✅ | ✅ | — | ✅ | ✅ |  |
