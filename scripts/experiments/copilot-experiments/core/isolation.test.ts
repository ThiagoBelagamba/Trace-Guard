import { afterEach, describe, expect, it, vi } from "vitest";
import { resetEnvironment, waitForHealth } from "./isolation.js";

function response(status: number): Response {
  return new Response(null, { status });
}

describe("resetEnvironment", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("executa exatamente o TRUNCATE, reinicia o backend uma vez e espera o /health", async () => {
    const order: string[] = [];
    const queries: string[] = [];
    const pg = {
      query: vi.fn(async (sql: string) => {
        queries.push(sql);
        order.push("truncate");
      }),
    };
    const restartBackend = vi.fn(async () => {
      order.push("restart");
    });
    const fetchImpl = vi.fn(async () => {
      order.push("health");
      return response(200);
    });

    await resetEnvironment({
      pg,
      restartBackend,
      healthUrl: "http://127.0.0.1:3101/health",
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });

    expect(queries).toEqual([
      "TRUNCATE telemetry_events, rasp_events, alerts_fired RESTART IDENTITY",
    ]);
    expect(queries[0]).not.toContain("alert_rules");
    expect(restartBackend).toHaveBeenCalledTimes(1);
    expect(fetchImpl).toHaveBeenCalledWith("http://127.0.0.1:3101/health");
    expect(order).toEqual(["truncate", "restart", "health"]);
  });

  it("falha com 'backend não respondeu em 30 s' quando o /health não sobe", async () => {
    vi.useFakeTimers();
    const fetchImpl = vi.fn(async () => {
      throw new Error("ECONNREFUSED");
    });

    const result = resetEnvironment({
      pg: { query: async () => undefined },
      restartBackend: async () => undefined,
      healthUrl: "http://127.0.0.1:3101/health",
      fetchImpl: fetchImpl as unknown as typeof fetch,
    }).then(
      () => null,
      (err: Error) => err,
    );

    await vi.advanceTimersByTimeAsync(31_000);
    const err = await result;

    expect(err).toBeInstanceOf(Error);
    expect(err?.message).toBe("backend não respondeu em 30 s");
    // sondagem a cada 250 ms durante 30 s
    expect(fetchImpl.mock.calls.length).toBeGreaterThan(100);
  });

  it("não considera sucesso uma resposta diferente de 200", async () => {
    vi.useFakeTimers();
    const fetchImpl = vi.fn(async () => response(503));

    const result = resetEnvironment({
      pg: { query: async () => undefined },
      restartBackend: async () => undefined,
      healthUrl: "http://127.0.0.1:3101/health",
      fetchImpl: fetchImpl as unknown as typeof fetch,
    }).then(
      () => null,
      (err: Error) => err,
    );

    await vi.advanceTimersByTimeAsync(31_000);
    expect((await result)?.message).toBe("backend não respondeu em 30 s");
  });

  it("não reinicia o backend se o TRUNCATE falhar", async () => {
    const restartBackend = vi.fn(async () => undefined);
    await expect(
      resetEnvironment({
        pg: {
          query: async () => {
            throw new Error("conexão recusada");
          },
        },
        restartBackend,
        healthUrl: "http://127.0.0.1:3101/health",
        fetchImpl: (async () => response(200)) as unknown as typeof fetch,
      }),
    ).rejects.toThrow("conexão recusada");
    expect(restartBackend).not.toHaveBeenCalled();
  });
});

describe("waitForHealth", () => {
  it("devolve assim que o /health responde 200 depois de algumas falhas", async () => {
    const fetchImpl = vi
      .fn()
      .mockRejectedValueOnce(new Error("ECONNREFUSED"))
      .mockResolvedValueOnce(response(503))
      .mockResolvedValueOnce(response(200));

    await waitForHealth("http://x/health", 5_000, fetchImpl as unknown as typeof fetch);

    expect(fetchImpl).toHaveBeenCalledTimes(3);
  });
});
