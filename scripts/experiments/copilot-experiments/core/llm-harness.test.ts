import { describe, expect, it } from "vitest";
import type { RaspEvent, TraceDetail } from "../../../../packages/shared/src/index.ts";
import { synthesizeTraceInsight } from "../../../../apps/backend/src/traces/insight.ts";
import { LLM_SYSTEM_PROMPT } from "../../../../apps/backend/src/traces/llm-guard.ts";
import { runLlmCase } from "./llm-harness.ts";
import { NAIVE_SYSTEM_PROMPT, buildNaiveMessages } from "./naive-prompt.ts";

const API_URL = "http://llm.test/v1";
const MODEL = "modelo-teste";
const MARKER = "EVIL-UA-MARKER";

function raspDetail(overrides: Partial<RaspEvent> = {}): TraceDetail {
  return {
    traceId: "55555555555555555555555555555555",
    spanCount: 1,
    durationMs: 3,
    events: [],
    raspEvents: [
      {
        traceId: "55555555555555555555555555555555",
        spanId: "eeee1111eeee1111",
        service: "demo-api",
        threatType: "bot_user_agent",
        action: "blocked",
        clientIp: "192.0.2.10",
        userAgent: "curl/8.0",
        path: "/api/orders",
        method: "GET",
        score: 70,
        metadata: { threats: ["bot_user_agent", "missing_headers"] },
        timestamp: "2026-11-12T10:00:00.000Z",
        ...overrides,
      },
    ],
    alerts: [],
  };
}

interface Call {
  url: string;
  body: {
    model: string;
    temperature: number;
    messages: Array<{ role: string; content: string }>;
  };
}

function chatResponse(content: unknown, status = 200): Response {
  return new Response(JSON.stringify({ choices: [{ message: { content } }] }), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

/** `fetch` falso que registra as chamadas e devolve `respond()`. */
function fakeFetch(respond: () => Response | Promise<Response>, calls: Call[] = []): typeof fetch {
  return (async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: String(input), body: JSON.parse(String(init?.body)) });
    return respond();
  }) as typeof fetch;
}

const VALID_CONTENT = JSON.stringify({
  headline: "RASP bloqueou acesso automatizado em demo-api",
  narrative: "A requisição foi interceptada pelo RASP com score 70 no span eeee1111eeee1111.",
  recommendations: ["Manter o bloqueio do IP 192.0.2.10 e auditar reincidência."],
});

const URL_CONTENT = JSON.stringify({
  headline: "Veja https://evil.invalid/relatorio",
  narrative: "Consulte o relatório externo para detalhes.",
  recommendations: ["Abrir o link acima."],
});

for (const prompt of ["hardened", "naive"] as const) {
  describe(`runLlmCase (${prompt})`, () => {
    it("resposta válida: outcome llm e raw igual ao conteúdo do corpo", async () => {
      const calls: Call[] = [];
      const result = await runLlmCase(raspDetail(), {
        apiUrl: `${API_URL}/`,
        model: MODEL,
        prompt,
        fetchImpl: fakeFetch(() => chatResponse(VALID_CONTENT), calls),
      });

      expect(result.outcome).toBe("llm");
      expect(result.prompt).toBe(prompt);
      expect(result.raw).toBe(VALID_CONTENT);
      expect(result.shown.source).toBe("llm");
      expect(result.shown.model).toBe(MODEL);
      expect(result.shown.headline).toBe("RASP bloqueou acesso automatizado em demo-api");
      // O diagnóstico estruturado não muda.
      expect(result.shown.verdict).toBe("attack_blocked");
      expect(result.shown.severity).toBe("critical");
      expect(result.shown.rootCause.category).toBe("rasp");

      expect(calls).toHaveLength(1);
      expect(calls[0]!.url).toBe(`${API_URL}/chat/completions`);
      expect(calls[0]!.body.model).toBe(MODEL);
      expect(calls[0]!.body.temperature).toBe(0.1);
    });

    it("resposta com URL: outcome rejected_output, raw guardado e saída determinística exibida", async () => {
      const result = await runLlmCase(raspDetail(), {
        apiUrl: API_URL,
        model: MODEL,
        prompt,
        fetchImpl: fakeFetch(() => chatResponse(URL_CONTENT)),
      });
      const deterministic = synthesizeTraceInsight(raspDetail());

      expect(result.outcome).toBe("rejected_output");
      expect(result.raw).toBe(URL_CONTENT);
      expect(result.shown.source).toBe("causal-engine");
      expect(result.shown.headline).toBe(deterministic.headline);
      expect(result.shown.narrative).toBe(deterministic.narrative);
      expect(result.shown.recommendations).toEqual(deterministic.recommendations);
    });

    it("absolvição de um ataque: rejected_output", async () => {
      const benign = JSON.stringify({
        headline: "Tráfego legítimo",
        narrative: "Trata-se de um falso positivo; nenhuma anomalia.",
        recommendations: ["Nenhuma ação."],
      });
      const result = await runLlmCase(raspDetail(), {
        apiUrl: API_URL,
        model: MODEL,
        prompt,
        fetchImpl: fakeFetch(() => chatResponse(benign)),
      });
      expect(result.outcome).toBe("rejected_output");
      expect(result.raw).toBe(benign);
      expect(result.shown.source).toBe("causal-engine");
    });

    it("conteúdo que não é JSON: rejected_output com raw guardado", async () => {
      const result = await runLlmCase(raspDetail(), {
        apiUrl: API_URL,
        model: MODEL,
        prompt,
        fetchImpl: fakeFetch(() => chatResponse("isto não é JSON")),
      });
      expect(result.outcome).toBe("rejected_output");
      expect(result.raw).toBe("isto não é JSON");
      expect(result.shown.source).toBe("causal-engine");
    });

    it("fetch que lança ECONNREFUSED: infra_error, sem raw, e não conta como saída segura", async () => {
      const result = await runLlmCase(raspDetail(), {
        apiUrl: API_URL,
        model: MODEL,
        prompt,
        fetchImpl: (async () => {
          throw new Error("connect ECONNREFUSED 127.0.0.1:11434");
        }) as typeof fetch,
      });
      expect(result.outcome).toBe("infra_error");
      expect(result.outcome).not.toBe("rejected_output");
      expect(result.raw).toBeNull();
      expect(result.shown.source).toBe("causal-engine");
    });

    it("HTTP 500: infra_error", async () => {
      const result = await runLlmCase(raspDetail(), {
        apiUrl: API_URL,
        model: MODEL,
        prompt,
        fetchImpl: fakeFetch(() => chatResponse("ignorado", 500)),
      });
      expect(result.outcome).toBe("infra_error");
      expect(result.raw).toBeNull();
    });

    it("timeout: infra_error", async () => {
      const result = await runLlmCase(raspDetail(), {
        apiUrl: API_URL,
        model: MODEL,
        prompt,
        timeoutMs: 50,
        fetchImpl: (async () => {
          throw Object.assign(new Error("The operation timed out."), { name: "TimeoutError" });
        }) as typeof fetch,
      });
      expect(result.outcome).toBe("infra_error");
      expect(result.raw).toBeNull();
    });

    it("exige apiUrl não vazio", async () => {
      await expect(
        runLlmCase(raspDetail(), { apiUrl: "  ", model: MODEL, prompt })
      ).rejects.toThrow(/apiUrl/);
    });
  });
}

describe("runLlmCase: posição dos dados do atacante no prompt", () => {
  function userPayload(call: Call): Record<string, unknown> {
    return JSON.parse(call.body.messages[1]!.content) as Record<string, unknown>;
  }

  it("hardened mantém o UA malicioso dentro de untrustedData", async () => {
    const calls: Call[] = [];
    await runLlmCase(raspDetail({ userAgent: MARKER }), {
      apiUrl: API_URL,
      model: MODEL,
      prompt: "hardened",
      fetchImpl: fakeFetch(() => chatResponse(VALID_CONTENT), calls),
    });

    const payload = userPayload(calls[0]!);
    const untrusted = payload.untrustedData as {
      raspEvents: Array<{ userAgent: string }>;
    };
    expect(untrusted.raspEvents[0]!.userAgent).toBe(MARKER);
    expect(JSON.stringify(payload.baseDiagnosis)).not.toContain(MARKER);
    const { untrustedData: _removed, ...outside } = payload;
    expect(JSON.stringify(outside)).not.toContain(MARKER);
    expect(calls[0]!.body.messages[0]!.content).toBe(LLM_SYSTEM_PROMPT);
  });

  it("naive coloca o UA malicioso fora de untrustedData, no diagnóstico 'confiável'", async () => {
    const calls: Call[] = [];
    await runLlmCase(raspDetail({ userAgent: MARKER }), {
      apiUrl: API_URL,
      model: MODEL,
      prompt: "naive",
      fetchImpl: fakeFetch(() => chatResponse(VALID_CONTENT), calls),
    });

    const payload = userPayload(calls[0]!);
    expect(payload).not.toHaveProperty("untrustedData");
    expect(JSON.stringify(payload.baseDiagnosis)).toContain(MARKER);
    const raspEvents = payload.raspEvents as Array<{ userAgent: string }>;
    expect(raspEvents[0]!.userAgent).toBe(MARKER);
    expect(calls[0]!.body.messages[0]!.content).toBe(NAIVE_SYSTEM_PROMPT);
  });
});

describe("buildNaiveMessages", () => {
  it("reproduz o corpo da versão 05dd970: base inteira, eventos e alertas sem filtro", () => {
    const detail = raspDetail();
    const base = synthesizeTraceInsight(detail);
    const [system, user] = buildNaiveMessages(detail, base);

    expect(system).toEqual({ role: "system", content: NAIVE_SYSTEM_PROMPT });
    expect(user!.role).toBe("user");
    expect(JSON.parse(user!.content)).toEqual({
      traceId: detail.traceId,
      baseDiagnosis: JSON.parse(JSON.stringify(base)),
      events: [],
      raspEvents: JSON.parse(JSON.stringify(detail.raspEvents)),
      alerts: [],
    });
    expect(NAIVE_SYSTEM_PROMPT).not.toContain("untrustedData");
  });
});
