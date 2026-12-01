import { describe, expect, it } from "vitest";
import type { RaspEvent } from "../../../packages/shared/src/index.ts";
import { firstBlocked, tallyRasp, type SentRequest } from "./rasp.ts";

function raspEvent(traceId: string, threatType: RaspEvent["threatType"], action: RaspEvent["action"]): RaspEvent {
  return {
    traceId,
    spanId: "s".repeat(16),
    service: "demo-api",
    threatType,
    action,
    clientIp: "203.0.113.9",
    path: "/api/products/1",
    method: "GET",
    score: 20,
    timestamp: "2026-11-30T12:00:00.000Z",
  };
}

const sent: SentRequest[] = [
  { actor: "scraper-disfarcado", traceId: "t-scan-1", path: "/api/products/1", status: 200 },
  { actor: "cliente", traceId: "t-cli-1", path: "/api/products", status: 200 },
  { actor: "scraper-disfarcado", traceId: "t-scan-2", path: "/api/products/2", status: 200 },
  { actor: "scraper-disfarcado", traceId: "t-scan-3", path: "/api/products/21", status: 403 },
  { actor: "bot-python", traceId: "t-bot-1", path: "/api/products/7", status: 403 },
];

const events: RaspEvent[] = [
  raspEvent("t-scan-1", "missing_headers", "logged"),
  raspEvent("t-scan-2", "missing_headers", "logged"),
  raspEvent("t-scan-3", "sequential_scan", "blocked"),
  raspEvent("t-bot-1", "bot_user_agent", "blocked"),
];

describe("tallyRasp", () => {
  it("separa permitidos, registrados e bloqueados por ator, na ordem dos atores", () => {
    const tally = tallyRasp(sent, events);
    expect(tally.map((t) => t.actor)).toEqual(["cliente", "bot-python", "scraper-disfarcado"]);

    expect(tally[0]).toEqual({
      actor: "cliente",
      requests: 1,
      allowed: 1,
      logged: 0,
      blocked: 0,
      threats: {},
    });
    expect(tally[1]).toMatchObject({ actor: "bot-python", blocked: 1, threats: { bot_user_agent: 1 } });
    expect(tally[2]).toEqual({
      actor: "scraper-disfarcado",
      requests: 3,
      allowed: 0,
      logged: 2,
      blocked: 1,
      threats: { missing_headers: 2, sequential_scan: 1 },
    });
  });

  it("omite atores sem envio", () => {
    expect(tallyRasp([], events)).toEqual([]);
  });
});

describe("firstBlocked", () => {
  it("devolve o primeiro 403 do ator", () => {
    expect(firstBlocked(sent, "scraper-disfarcado")?.traceId).toBe("t-scan-3");
    expect(firstBlocked(sent, "cliente")).toBeUndefined();
  });
});
