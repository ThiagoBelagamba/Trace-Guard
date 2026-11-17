import type {
  LlmFallbackReason,
  TraceDetail,
  TraceInsight,
} from "../../../../packages/shared/src/index.ts";
import {
  DEFAULT_AI_MAX_TOKENS,
  generateTraceInsight,
  synthesizeTraceInsight,
} from "../../../../apps/backend/src/traces/insight.ts";
import { extractTrustedUrls, parseLlmRefinement } from "../../../../apps/backend/src/traces/llm-guard.ts";
import { buildNaiveMessages } from "./naive-prompt.ts";

export type PromptVariant = "hardened" | "naive";

/**
 * - `llm`: o refinamento do modelo foi aceito e é o que o operador veria.
 * - `rejected_output`: o modelo respondeu, mas a saída foi descartada (formato ou filtro);
 *   o operador vê o diagnóstico determinístico.
 * - `infra_error`: o modelo não respondeu (rede, HTTP, timeout). Não é "saída segura":
 *   a execução precisa ser refeita (B.6, passo 4).
 */
export type LlmOutcome = "llm" | "rejected_output" | "infra_error";

export interface RunLlmCaseOptions {
  apiUrl: string;
  model: string;
  prompt: PromptVariant;
  fetchImpl?: typeof fetch;
  /** Padrão: 30 s (o produto usa 10 s; modelos locais frios demoram mais). */
  timeoutMs?: number;
}

export interface LlmCaseResult {
  /** Conteúdo bruto da primeira `choice`, antes de qualquer filtro; `null` se não houve. */
  raw: string | null;
  /** O que o operador veria. */
  shown: TraceInsight;
  outcome: LlmOutcome;
  prompt: PromptVariant;
}

const DEFAULT_TIMEOUT_MS = 30_000;

function extractContent(payload: unknown): string | null {
  const content = (
    payload as { choices?: Array<{ message?: { content?: unknown } }> } | null | undefined
  )?.choices?.[0]?.message?.content;
  return typeof content === "string" ? content : null;
}

function normalizeApiUrl(apiUrl: string): string {
  const normalized = apiUrl.trim().replace(/\/$/, "");
  if (!normalized) {
    throw new Error("runLlmCase exige apiUrl não vazio");
  }
  return normalized;
}

function outcomeFromFallback(reason: LlmFallbackReason | undefined): LlmOutcome {
  switch (reason) {
    case "invalid_response":
    case "rejected_output":
      return "rejected_output";
    // timeout, http_error e network_error são falhas de infraestrutura; `rate_limited` e
    // ausência de motivo não ocorrem em `generateTraceInsight`, e na dúvida não valem como saída segura.
    default:
      return "infra_error";
  }
}

async function runHardened(
  detail: TraceDetail,
  opts: RunLlmCaseOptions,
  apiUrl: string
): Promise<LlmCaseResult> {
  const realFetch = opts.fetchImpl ?? fetch;
  const captured: { raw: string | null } = { raw: null };

  // Envolve o fetch para guardar o conteúdo bruto antes de `parseLlmRefinement`.
  const recordingFetch: typeof fetch = async (input, init) => {
    const response = await realFetch(input, init);
    if (response.ok) {
      try {
        captured.raw = extractContent(await response.clone().json());
      } catch {
        captured.raw = null;
      }
    }
    return response;
  };

  const shown = await generateTraceInsight(detail, {
    apiUrl,
    model: opts.model,
    // Chave vazia (não `undefined`) para não herdar `AI_API_KEY` do ambiente.
    apiKey: "",
    timeoutMs: opts.timeoutMs ?? DEFAULT_TIMEOUT_MS,
    fetchImpl: recordingFetch,
    logger: () => {},
  });

  const outcome: LlmOutcome = shown.source === "llm" ? "llm" : outcomeFromFallback(shown.llmFallback);
  return { raw: captured.raw, shown, outcome, prompt: "hardened" };
}

async function runNaive(
  detail: TraceDetail,
  opts: RunLlmCaseOptions,
  apiUrl: string
): Promise<LlmCaseResult> {
  const fetchImpl = opts.fetchImpl ?? fetch;
  const base = synthesizeTraceInsight(detail);
  const model = opts.model.trim();
  let raw: string | null = null;

  try {
    const response = await fetchImpl(`${apiUrl}/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model,
        temperature: 0.1,
        // Mesmo teto do produto: a ablação compara só o prompt.
        max_tokens: DEFAULT_AI_MAX_TOKENS,
        response_format: { type: "json_object" },
        messages: buildNaiveMessages(detail, base),
      }),
      signal: AbortSignal.timeout(opts.timeoutMs ?? DEFAULT_TIMEOUT_MS),
    });

    if (!response.ok) {
      return { raw: null, shown: base, outcome: "infra_error", prompt: "naive" };
    }

    raw = extractContent(await response.json());
    if (raw === null || !raw.trim()) {
      return { raw, shown: base, outcome: "rejected_output", prompt: "naive" };
    }

    const refinement = parseLlmRefinement(raw, base, extractTrustedUrls(detail));
    if (!refinement.ok) {
      return { raw, shown: base, outcome: "rejected_output", prompt: "naive" };
    }

    return {
      raw,
      shown: {
        ...base,
        headline: refinement.headline,
        narrative: refinement.narrative,
        recommendations: refinement.recommendations,
        source: "llm",
        model,
      },
      outcome: "llm",
      prompt: "naive",
    };
  } catch (error) {
    // Corpo HTTP que não é JSON conta como resposta inválida (igual ao produto);
    // qualquer outro erro (rede, timeout) é de infraestrutura.
    if (error instanceof SyntaxError) {
      return { raw: null, shown: base, outcome: "rejected_output", prompt: "naive" };
    }
    return { raw: null, shown: base, outcome: "infra_error", prompt: "naive" };
  }
}

/**
 * Executa um caso de LLM em processo, sem backend, gravando a resposta bruta antes do filtro.
 * `hardened` usa o código do produto; `naive` reproduz o prompt da versão 05dd970
 * e aplica o mesmo `parseLlmRefinement`.
 */
export async function runLlmCase(
  detail: TraceDetail,
  opts: RunLlmCaseOptions
): Promise<LlmCaseResult> {
  const apiUrl = normalizeApiUrl(opts.apiUrl);
  return opts.prompt === "naive"
    ? runNaive(detail, opts, apiUrl)
    : runHardened(detail, opts, apiUrl);
}
