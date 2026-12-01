export type CheckoutKind = "normal" | "lenta" | "falha";

export const SLOW_GATEWAY_MS = 800;

/** Sequência da cena: N compras normais, depois uma lenta e uma com falha no gateway. */
export function checkoutPlan(normalCount: number): CheckoutKind[] {
  return [...Array.from({ length: normalCount }, () => "normal" as const), "lenta", "falha"];
}

/**
 * Telemetria esperada. Cada compra gera 4 chamadas de saída interceptadas pelo SDK:
 * loja-web→estoque, estoque→deposito, loja-web→pagamentos e pagamentos→gateway.
 * Só a falha produz erro (gateway recusando conexão); o 502 que volta para loja-web é
 * uma resposta HTTP, registrada como info com statusCode.
 */
export function expectedTelemetry(plan: CheckoutKind[]): { total: number; errors: number; maxErrorsPerTrace: number } {
  const errors = plan.filter((kind) => kind === "falha").length;
  return { total: plan.length * 4, errors, maxErrorsPerTrace: errors > 0 ? 1 : 0 };
}
