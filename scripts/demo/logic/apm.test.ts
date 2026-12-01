import { describe, expect, it } from "vitest";
import { checkoutPlan, expectedTelemetry } from "./apm.ts";

describe("checkoutPlan", () => {
  it("termina com uma compra lenta e uma com falha", () => {
    const plan = checkoutPlan(6);
    expect(plan).toHaveLength(8);
    expect(plan.slice(0, 6).every((k) => k === "normal")).toBe(true);
    expect(plan.slice(-2)).toEqual(["lenta", "falha"]);
  });
});

describe("expectedTelemetry", () => {
  it("conta 4 chamadas por compra e 1 erro só na falha", () => {
    expect(expectedTelemetry(checkoutPlan(6))).toEqual({ total: 32, errors: 1, maxErrorsPerTrace: 1 });
  });

  it("fica abaixo dos limiares das regras de alerta (taxa 20%, 10 erros, 3 no mesmo trace)", () => {
    const t = expectedTelemetry(checkoutPlan(6));
    expect(t.errors / t.total).toBeLessThan(0.2);
    expect(t.errors).toBeLessThan(10);
    expect(t.maxErrorsPerTrace).toBeLessThan(3);
  });
});
