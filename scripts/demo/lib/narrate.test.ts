import { describe, expect, it } from "vitest";
import { createNarrator, formatElapsed } from "./narrate.ts";

function collect() {
  const lines: string[] = [];
  let t = 0;
  const narrator = createNarrator({
    color: false,
    write: (line) => lines.push(line),
    now: () => t,
  });
  return { lines, narrator, advance: (ms: number) => (t += ms) };
}

describe("formatElapsed", () => {
  it("formata em mm:ss", () => {
    expect(formatElapsed(0)).toBe("00:00");
    expect(formatElapsed(75_400)).toBe("01:15");
  });
});

describe("createNarrator", () => {
  it("numera as etapas em sequência com o cronômetro", () => {
    const { lines, narrator, advance } = collect();
    narrator.step("primeira");
    advance(3_000);
    narrator.step("segunda");
    expect(lines.some((l) => l.includes("[00:00]") && l.includes("1. primeira"))).toBe(true);
    expect(lines.some((l) => l.includes("[00:03]") && l.includes("2. segunda"))).toBe(true);
  });

  it("não emite códigos ANSI sem cor", () => {
    const { lines, narrator } = collect();
    narrator.title("Demo", "subtítulo");
    narrator.step("etapa");
    narrator.ok("ok");
    narrator.warn("cuidado");
    narrator.fail("falhou");
    narrator.look("aba Segurança");
    narrator.summary([["Bloqueados", 5]]);
    expect(lines.join("\n")).not.toContain("\u001b[");
  });

  it("imprime o traceId completo", () => {
    const { lines, narrator } = collect();
    narrator.traces([{ label: "bot", traceId: "a".repeat(32) }]);
    expect(lines.join("\n")).toContain("a".repeat(32));
  });

  it("indica onde olhar no dashboard", () => {
    const { lines, narrator } = collect();
    narrator.look("aba Segurança");
    expect(lines.join("\n")).toContain("No dashboard: aba Segurança");
  });
});
