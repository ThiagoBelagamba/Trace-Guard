import { describe, expect, it } from "vitest";
import type { AlertFired, UptimeCheck, UptimeMonitor } from "../../../packages/shared/src/index.ts";
import { findUptimeAlert, latestCheckedAt, monitorUrl, newChecksSince, planMonitor } from "./uptime.ts";

function check(id: string, monitorId: string, status: UptimeCheck["status"], checkedAt: string): UptimeCheck {
  return { id, monitorId, status, latencyMs: 5, statusCode: status === "up" ? 200 : null, checkedAt };
}

function alert(id: string, metadata?: Record<string, unknown>): AlertFired {
  return {
    id,
    ruleId: "r",
    ruleName: "Uptime",
    service: "uptime",
    severity: "critical",
    title: "Uptime: api-parceiro indisponível",
    message: "m",
    eventCount: 2,
    suppressed: false,
    firedAt: "2026-11-30T12:00:30.000Z",
    metadata,
  };
}

describe("monitorUrl", () => {
  it("monta a URL de health", () => {
    expect(monitorUrl("host.docker.internal", 4310)).toBe("http://host.docker.internal:4310/health");
  });
});

describe("newChecksSince", () => {
  it("filtra pelo monitor e pelo instante, em ordem cronológica", () => {
    const checks = [
      check("c4", "m1", "down", "2026-11-30T12:00:45.000Z"),
      check("x", "outro", "up", "2026-11-30T12:00:40.000Z"),
      check("c3", "m1", "down", "2026-11-30T12:00:30.000Z"),
      check("c2", "m1", "up", "2026-11-30T12:00:15.000Z"),
      check("c1", "m1", "up", "2026-11-30T12:00:00.000Z"),
    ];
    expect(newChecksSince(checks, "m1", "2026-11-30T12:00:00.000Z").map((c) => c.id)).toEqual(["c2", "c3", "c4"]);
  });
});

describe("findUptimeAlert", () => {
  it("acha pelo monitorId do metadata e ignora alertas sem metadata", () => {
    const alerts = [alert("sem"), alert("outro", { monitorId: "m2" }), alert("certo", { monitorId: "m1" })];
    expect(findUptimeAlert(alerts, "m1")?.id).toBe("certo");
    expect(findUptimeAlert(alerts, "m9")).toBeUndefined();
  });
});

describe("findUptimeAlert com alertas já conhecidos", () => {
  it("ignora alertas de execuções anteriores do mesmo monitor", () => {
    const alerts = [alert("velho", { monitorId: "m1" }), alert("novo", { monitorId: "m1" })];
    expect(findUptimeAlert(alerts, "m1", new Set(["velho"]))?.id).toBe("novo");
    expect(findUptimeAlert([alert("velho", { monitorId: "m1" })], "m1", new Set(["velho"]))).toBeUndefined();
  });
});

describe("latestCheckedAt", () => {
  it("devolve o instante (do servidor) da checagem mais recente, ou o padrão", () => {
    const checks = [
      check("c1", "m1", "up", "2026-11-30T12:00:00.000Z"),
      check("c2", "m1", "down", "2026-11-30T12:00:15.000Z"),
    ];
    expect(latestCheckedAt(checks, "2026-11-30T11:00:00.000Z")).toBe("2026-11-30T12:00:15.000Z");
    expect(latestCheckedAt([], "2026-11-30T11:00:00.000Z")).toBe("2026-11-30T11:00:00.000Z");
  });
});

function monitor(id: string, name: string, url: string, enabled = false): UptimeMonitor {
  return { id, name, url, intervalSec: 60, timeoutMs: 5000, expectedStatus: 200, enabled, createdAt: "2026-11-30T12:00:00.000Z" };
}

describe("planMonitor", () => {
  const url = "http://localhost:4310/health";

  it("cria quando não existe monitor com o nome", () => {
    expect(planMonitor([monitor("x", "outro", url)], "api-parceiro", url)).toEqual({ action: "create", deleteIds: [] });
  });

  it("reaproveita o monitor existente (o id da linha no dashboard continua válido) e reativa", () => {
    const plan = planMonitor([monitor("m1", "api-parceiro", url)], "api-parceiro", url);
    expect(plan).toEqual({ action: "reuse", id: "m1", deleteIds: [], patch: { enabled: true, intervalSec: 10, timeoutMs: 3000 } });
  });

  it("atualiza a URL quando mudou (ex.: DEMO_UPTIME_HOST)", () => {
    const plan = planMonitor([monitor("m1", "api-parceiro", "http://localhost:9/health")], "api-parceiro", url);
    expect(plan).toMatchObject({ action: "reuse", id: "m1", patch: { url, enabled: true } });
  });

  it("mantém o primeiro e apaga duplicados", () => {
    const plan = planMonitor([monitor("m1", "api-parceiro", url), monitor("m2", "api-parceiro", url)], "api-parceiro", url);
    expect(plan).toMatchObject({ action: "reuse", id: "m1", deleteIds: ["m2"] });
  });
});
