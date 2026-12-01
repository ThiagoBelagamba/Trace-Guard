import type {
  LlmFallbackReason,
  RaspEvent,
  TraceDetail,
  TraceInsight,
} from "../../../packages/shared/src/index.ts";
import { DemoError } from "../lib/api.ts";

export interface LockedField {
  label: string;
  equal: boolean;
  heuristic: string;
  llm: string;
}

function sameList(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((value, i) => value === b[i]);
}

/** Campos que o LLM não pode alterar (o guard do backend descarta saídas que tentem). */
export function compareLockedFields(heuristic: TraceInsight, llm: TraceInsight): LockedField[] {
  const scalar = (label: string, a: string | null, b: string | null): LockedField => ({
    label,
    equal: a === b,
    heuristic: a ?? "—",
    llm: b ?? "—",
  });
  return [
    scalar("Veredito", heuristic.verdict, llm.verdict),
    scalar("Severidade", heuristic.severity, llm.severity),
    scalar("Categoria da causa raiz", heuristic.rootCause.category, llm.rootCause.category),
    scalar("Serviço da causa raiz", heuristic.rootCause.service, llm.rootCause.service),
    scalar("Span da causa raiz", heuristic.rootCause.spanId, llm.rootCause.spanId),
    {
      label: "Pilares correlacionados",
      equal: sameList(heuristic.correlatedPillars, llm.correlatedPillars),
      heuristic: heuristic.correlatedPillars.join(", "),
      llm: llm.correlatedPillars.join(", "),
    },
    {
      label: "Cadeia causal",
      equal: sameList(heuristic.causalChain, llm.causalChain),
      heuristic: `${heuristic.causalChain.length} passos`,
      llm: `${llm.causalChain.length} passos`,
    },
  ];
}

/** Alvo da investigação: o traceId informado; senão o bloqueio mais recente; senão o evento mais recente. */
export function pickTarget(events: RaspEvent[], argTraceId?: string): string | null {
  if (argTraceId) return argTraceId;
  return events.find((e) => e.action === "blocked")?.traceId ?? events[0]?.traceId ?? null;
}

interface ToolResult {
  isError?: boolean;
  content?: Array<{ type?: string; text?: string }>;
}

export function parseInvestigateResult(result: unknown): { trace: TraceDetail; insight: TraceInsight } {
  const tool = (result ?? {}) as ToolResult;
  const text = tool.content?.[0]?.text ?? "";
  if (tool.isError) throw new DemoError(`MCP investigate_trace: ${text}`);
  try {
    return JSON.parse(text) as { trace: TraceDetail; insight: TraceInsight };
  } catch {
    throw new DemoError("MCP investigate_trace devolveu um conteúdo que não é JSON");
  }
}

export type SourceKind = "llm" | "fallback" | "no-llm";

export function sourceKind(insight: TraceInsight): SourceKind {
  if (insight.source === "llm") return "llm";
  return insight.llmFallback ? "fallback" : "no-llm";
}

const FALLBACK_LABELS: Record<LlmFallbackReason, string> = {
  timeout: "timeout",
  http_error: "erro HTTP",
  network_error: "falha de rede",
  invalid_response: "resposta inválida",
  rejected_output: "resposta rejeitada pelo filtro",
  rate_limited: "limite de chamadas",
};

export function sourceLabel(insight: TraceInsight): string {
  switch (sourceKind(insight)) {
    case "llm":
      return `LLM (${insight.model ?? "modelo desconhecido"})`;
    case "fallback":
      return `Motor Causal · LLM indisponível (${FALLBACK_LABELS[insight.llmFallback!]})`;
    case "no-llm":
      return "Motor Causal (backend sem LLM configurado)";
  }
}

export const LLM_START_HINT =
  "AI_API_URL=http://localhost:11434/v1 AI_MODEL=qwen2.5:3b-instruct AI_TIMEOUT_MS=30000 pnpm dev:backend";
