import { describe, expect, it } from "vitest";
import type { RaspEvent, TraceDetail, TraceInsight } from "../../../packages/shared/src/index.ts";
import { DemoError } from "../lib/api.ts";
import {
  compareLockedFields,
  parseInvestigateResult,
  pickTarget,
  sourceKind,
  sourceLabel,
} from "./copiloto.ts";

const base: TraceInsight = {
  traceId: "t".repeat(32),
  verdict: "attack_blocked",
  severity: "warning",
  headline: "Ataque bloqueado",
  narrative: "O RASP bloqueou um bot.",
  rootCause: { category: "rasp", summary: "bot", service: "demo-api", spanId: "s1" },
  causalChain: ["passo 1", "passo 2"],
  recommendations: ["revisar"],
  correlatedPillars: ["rasp"],
  source: "causal-engine",
  generatedAt: "2026-11-30T12:00:00.000Z",
};

function raspEvent(traceId: string, action: RaspEvent["action"]): RaspEvent {
  return {
    traceId,
    spanId: "s".repeat(16),
    service: "demo-api",
    threatType: "bot_user_agent",
    action,
    clientIp: "203.0.113.9",
    path: "/api/products/1",
    method: "GET",
    score: 70,
    timestamp: "2026-11-30T12:00:00.000Z",
  };
}

describe("compareLockedFields", () => {
  it("considera idênticos os 7 campos travados quando só a redação muda", () => {
    const fields = compareLockedFields(base, {
      ...base,
      headline: "x",
      narrative: "y",
      recommendations: ["z"],
      source: "llm",
    });
    expect(fields.map((f) => f.label)).toEqual([
      "Veredito",
      "Severidade",
      "Categoria da causa raiz",
      "Serviço da causa raiz",
      "Span da causa raiz",
      "Pilares correlacionados",
      "Cadeia causal",
    ]);
    expect(fields.every((f) => f.equal)).toBe(true);
    expect(fields.find((f) => f.label === "Cadeia causal")?.heuristic).toBe("2 passos");
  });

  it("aponta divergência só no campo alterado", () => {
    const fields = compareLockedFields(base, { ...base, verdict: "normal" });
    expect(fields.filter((f) => !f.equal).map((f) => f.label)).toEqual(["Veredito"]);
  });
});

describe("pickTarget", () => {
  it("prefere o bloqueio mais recente", () => {
    const events = [raspEvent("logged", "logged"), raspEvent("blocked1", "blocked"), raspEvent("blocked2", "blocked")];
    expect(pickTarget(events)).toBe("blocked1");
  });

  it("usa o traceId informado e devolve null sem eventos", () => {
    expect(pickTarget([], "abc")).toBe("abc");
    expect(pickTarget([])).toBeNull();
    expect(pickTarget([raspEvent("only", "logged")])).toBe("only");
  });
});

describe("parseInvestigateResult", () => {
  const trace: TraceDetail = { traceId: base.traceId, events: [], raspEvents: [], spanCount: 0, durationMs: null };

  it("lê trace e insight do texto JSON", () => {
    const parsed = parseInvestigateResult({
      content: [{ type: "text", text: JSON.stringify({ trace, insight: base }) }],
    });
    expect(parsed.trace).toEqual(trace);
    expect(parsed.insight).toEqual(base);
  });

  it("converte isError em DemoError", () => {
    const err = (() => {
      try {
        parseInvestigateResult({ isError: true, content: [{ type: "text", text: "Trace não encontrado: x" }] });
      } catch (e) {
        return e;
      }
    })();
    expect(err).toBeInstanceOf(DemoError);
    expect((err as Error).message).toContain("Trace não encontrado");
  });
});

describe("sourceKind / sourceLabel", () => {
  it("identifica a redação do LLM", () => {
    const insight = { ...base, source: "llm" as const, model: "qwen2.5:3b-instruct" };
    expect(sourceKind(insight)).toBe("llm");
    expect(sourceLabel(insight)).toBe("LLM (qwen2.5:3b-instruct)");
  });

  it("explica a queda para o Motor Causal", () => {
    const insight = { ...base, llmFallback: "timeout" as const };
    expect(sourceKind(insight)).toBe("fallback");
    expect(sourceLabel(insight)).toBe("Motor Causal · LLM indisponível (timeout)");
  });

  it("reconhece backend sem LLM", () => {
    expect(sourceKind(base)).toBe("no-llm");
    expect(sourceLabel(base)).toBe("Motor Causal (backend sem LLM configurado)");
  });
});
