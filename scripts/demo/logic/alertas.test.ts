import { describe, expect, it } from "vitest";
import type { AlertFired, AlertRule } from "../../../packages/shared/src/index.ts";
import { incidentAlerts, incidentCounts, rulesPossiblyInCooldown, statsDelta } from "./alertas.ts";

const NOW = Date.parse("2026-11-30T12:00:00.000Z");
const minutesAgo = (m: number) => new Date(NOW - m * 60_000).toISOString();

function rule(id: string, name: string, ruleType: AlertRule["ruleType"], cooldownMin: number): AlertRule {
  return {
    id,
    name,
    ruleType,
    service: null,
    threshold: 1,
    windowMin: 5,
    cooldownMin,
    enabled: true,
    createdAt: "2026-11-01T00:00:00.000Z",
  };
}

function fired(ruleId: string, firedAt: string, suppressed = false): AlertFired {
  return {
    id: `${ruleId}-${firedAt}`,
    ruleId,
    ruleName: ruleId,
    service: "all",
    severity: "warning",
    title: "t",
    message: "m",
    eventCount: 1,
    suppressed,
    firedAt,
  };
}

const rules = [
  rule("rate", "Taxa de erro elevada", "error_rate", 15),
  rule("rasp", "RASP: pico de ameaças", "rasp_threat_count", 10),
];

describe("rulesPossiblyInCooldown", () => {
  it("inclui regra de erro disparada dentro do cooldown", () => {
    expect(rulesPossiblyInCooldown([fired("rate", minutesAgo(5))], rules, NOW)).toEqual(["Taxa de erro elevada"]);
  });

  it("ignora disparo fora do cooldown", () => {
    expect(rulesPossiblyInCooldown([fired("rate", minutesAgo(20))], rules, NOW)).toEqual([]);
  });

  it("ignora alertas suprimidos", () => {
    expect(rulesPossiblyInCooldown([fired("rate", minutesAgo(5), true)], rules, NOW)).toEqual([]);
  });

  it("ignora regras que não são de erro de aplicação", () => {
    expect(rulesPossiblyInCooldown([fired("rasp", minutesAgo(1))], rules, NOW)).toEqual([]);
  });

  it("lista cada regra uma vez", () => {
    const alerts = [fired("rate", minutesAgo(1)), fired("rate", minutesAgo(2))];
    expect(rulesPossiblyInCooldown(alerts, rules, NOW)).toEqual(["Taxa de erro elevada"]);
  });
});

describe("statsDelta", () => {
  it("calcula a diferença e a taxa de supressão do intervalo", () => {
    expect(
      statsDelta({ fired: 3, suppressed: 3, suppressionRate: 50 }, { fired: 6, suppressed: 9, suppressionRate: 60 })
    ).toEqual({ fired: 3, suppressed: 6, suppressionRate: 67 });
  });

  it("devolve taxa 0 sem alertas novos", () => {
    const same = { fired: 4, suppressed: 2, suppressionRate: 33 };
    expect(statsDelta(same, same)).toEqual({ fired: 0, suppressed: 0, suppressionRate: 0 });
  });
});

describe("incidentAlerts", () => {
  it("devolve só alertas novos de regras de erro, sem depender do relógio", () => {
    const known = new Set(["rate-antigo"]);
    const alerts = [
      { ...fired("rate", minutesAgo(-60)), id: "rate-novo" },
      { ...fired("rasp", minutesAgo(0)), id: "rasp-novo" },
      { ...fired("rate", minutesAgo(0)), id: "rate-antigo" },
    ];
    expect(incidentAlerts(alerts, rules, known).map((a) => a.id)).toEqual(["rate-novo"]);
  });
});

describe("incidentCounts", () => {
  it("conta acionáveis e suprimidos entre os alertas novos de regras de erro", () => {
    const known = new Set(["velho"]);
    const alerts = [
      { ...fired("rate", minutesAgo(0.5)), id: "a" },
      { ...fired("rate", minutesAgo(0.4), true), id: "b" },
      { ...fired("rate", minutesAgo(0.3), true), id: "c" },
      { ...fired("rasp", minutesAgo(0.2)), id: "d" },
      { ...fired("rate", minutesAgo(5)), id: "velho" },
    ];
    expect(incidentCounts(alerts, rules, known)).toEqual({ fired: 1, suppressed: 2, suppressionRate: 67 });
  });
});
