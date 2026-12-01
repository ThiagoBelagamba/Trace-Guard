import type { AlertFired, AlertRule, AlertRuleType, AlertStats } from "../../../packages/shared/src/index.ts";

export const ERROR_RULE_TYPES: readonly AlertRuleType[] = ["error_rate", "error_count", "error_burst"];

/**
 * Regras de erro que dispararam (sem supressão) há menos que o próprio cooldown: um novo
 * incidente agora sairia suprimido. O cooldown vive na memória do backend; reiniciá-lo zera.
 */
export function rulesPossiblyInCooldown(alerts: AlertFired[], rules: AlertRule[], now: number): string[] {
  const names = new Set<string>();
  for (const rule of rules) {
    if (!ERROR_RULE_TYPES.includes(rule.ruleType)) continue;
    const recent = alerts.some(
      (a) => a.ruleId === rule.id && !a.suppressed && now - Date.parse(a.firedAt) < rule.cooldownMin * 60_000
    );
    if (recent) names.add(rule.name);
  }
  return [...names];
}

export interface StatsDelta {
  fired: number;
  suppressed: number;
  suppressionRate: number;
}

export function statsDelta(before: AlertStats, after: AlertStats): StatsDelta {
  const fired = Math.max(0, after.fired - before.fired);
  const suppressed = Math.max(0, after.suppressed - before.suppressed);
  const total = fired + suppressed;
  return { fired, suppressed, suppressionRate: total === 0 ? 0 : Math.round((100 * suppressed) / total) };
}

/**
 * Alertas novos (ids que não existiam antes da cena) das regras de erro. Comparar ids, e não
 * horários, evita depender do relógio do host contra o NOW() do PostgreSQL no Docker, e ignora
 * alertas de outras cenas rodando ao mesmo tempo (uptime, RASP).
 */
export function incidentAlerts(alerts: AlertFired[], rules: AlertRule[], knownIds: ReadonlySet<string>): AlertFired[] {
  const errorRules = new Set(rules.filter((r) => ERROR_RULE_TYPES.includes(r.ruleType)).map((r) => r.id));
  return alerts.filter((a) => errorRules.has(a.ruleId) && !knownIds.has(a.id));
}

/** Acionáveis × suprimidos entre os alertas novos das regras de erro. */
export function incidentCounts(alerts: AlertFired[], rules: AlertRule[], knownIds: ReadonlySet<string>): StatsDelta {
  const mine = incidentAlerts(alerts, rules, knownIds);
  const suppressed = mine.filter((a) => a.suppressed).length;
  return statsDelta({ fired: 0, suppressed: 0, suppressionRate: 0 }, { fired: mine.length - suppressed, suppressed, suppressionRate: 0 });
}
