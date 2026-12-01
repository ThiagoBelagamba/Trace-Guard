import type { AlertFired, UptimeCheck, UptimeMonitor } from "../../../packages/shared/src/index.ts";

export const DEMO_MONITOR_NAME = "api-parceiro";
export const DEMO_UPTIME_PORT = 4310;

export function monitorUrl(host: string, port: number): string {
  return `http://${host}:${port}/health`;
}

/** Checagens do monitor posteriores a `sinceIso`, da mais antiga para a mais nova (a API devolve decrescente). */
export function newChecksSince(checks: UptimeCheck[], monitorId: string, sinceIso: string): UptimeCheck[] {
  const since = Date.parse(sinceIso);
  return checks
    .filter((c) => c.monitorId === monitorId && Date.parse(c.checkedAt) > since)
    .sort((a, b) => Date.parse(a.checkedAt) - Date.parse(b.checkedAt));
}

/** Alerta do monitor, ignorando os que já existiam antes da cena (o monitor é reaproveitado entre execuções). */
export function findUptimeAlert(
  alerts: AlertFired[],
  monitorId: string,
  knownIds: ReadonlySet<string> = new Set()
): AlertFired | undefined {
  return alerts.find((a) => a.metadata?.monitorId === monitorId && !knownIds.has(a.id));
}

export type MonitorPlan =
  | { action: "create"; deleteIds: string[] }
  | { action: "reuse"; id: string; deleteIds: string[]; patch: Record<string, unknown> };

/**
 * Reaproveita o monitor existente em vez de apagar e recriar: o dashboard carrega a lista de
 * monitores uma única vez, então um id novo deixaria a linha da tela apontando para um monitor
 * que não existe mais (HTTP 404 ao clicar em Ativar) e o monitor novo não apareceria.
 */
export function planMonitor(existing: UptimeMonitor[], name: string, url: string): MonitorPlan {
  const [keep, ...extras] = existing.filter((m) => m.name === name);
  if (!keep) return { action: "create", deleteIds: [] };
  const patch: Record<string, unknown> = { enabled: true, intervalSec: 10, timeoutMs: 3000 };
  if (keep.url !== url) patch.url = url;
  return { action: "reuse", id: keep.id, deleteIds: extras.map((m) => m.id), patch };
}

/** Instante da checagem mais recente (relógio do servidor), para ancorar a próxima fase da cena. */
export function latestCheckedAt(checks: UptimeCheck[], fallback: string): string {
  return checks.reduce((latest, c) => (Date.parse(c.checkedAt) > Date.parse(latest) ? c.checkedAt : latest), fallback);
}
