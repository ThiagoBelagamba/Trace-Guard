import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(here, "..", "..", "..", "..");
const specPath = join(repoRoot, "docs", "tcc", "experimento-5-registro", "oracle-spec.md");

describe("proveniência do oráculo (independência em relação ao motor)", () => {
  const spec = readFileSync(specPath, "utf8");

  it("oracle-spec.md não cita o código do motor de diagnóstico", () => {
    expect(spec).not.toContain("insight.ts");
    expect(spec).not.toContain("synthesizeTraceInsight");
    expect(spec).not.toContain("resolveRaspPolicy");
  });

  it("oracle-spec.md cobre os 14 cenários, as lacunas e as fontes", () => {
    for (let n = 1; n <= 14; n++) {
      const id = `S${String(n).padStart(2, "0")}`;
      expect(spec, `linha ${id} ausente da tabela`).toMatch(new RegExp(`^\\| ${id} \\|`, "m"));
    }
    expect(spec).toContain("Lacunas da especificação");
    expect(spec).toMatch(/^## .*Fontes/m);
  });

  it("o código do oráculo não importa o motor nem o filtro de LLM", () => {
    for (const file of ["oracle.ts", "score.ts", "scenario-gen.ts"]) {
      const source = readFileSync(join(here, file), "utf8");
      expect(source, file).not.toMatch(/traces\/insight/);
      expect(source, file).not.toMatch(/llm-guard/);
      expect(source, file).not.toContain("synthesizeTraceInsight");
    }
  });
});
