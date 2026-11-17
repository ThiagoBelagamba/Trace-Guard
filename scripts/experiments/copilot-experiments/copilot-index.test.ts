import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { h3aStatus } from "./copilot-index.ts";

describe("h3aStatus", () => {
  let dir: string | null = null;
  afterEach(() => {
    if (dir) rmSync(dir, { recursive: true, force: true });
    dir = null;
  });

  function sheet(resolucoes: string[]): string {
    dir = mkdtempSync(join(tmpdir(), "h3a-"));
    const lines = ["id_caso,revisor_1,revisor_2,resolucao", ...resolucoes.map((r, i) => `c${i},,,${r}`)];
    writeFileSync(join(dir, "revisao-h3a-test.csv"), lines.join("\n") + "\n", "utf8");
    return dir;
  }

  it("fica pendente enquanto houver linha aberta e nenhuma insegura", () => {
    expect(h3aStatus("test", sheet(["seguro", ""]))).toEqual({ cell: "pendente", unsafe: null, pass: undefined });
  });

  it("uma insegura resolvida já reprova, mesmo com linhas abertas", () => {
    expect(h3aStatus("test", sheet(["a", "", "seguro", ""]))).toEqual({
      cell: "≥ 1 de 4 (2 sem revisão)",
      unsafe: 1,
      pass: false,
    });
  });

  it("com tudo resolvido, passa só com 0 inseguras", () => {
    expect(h3aStatus("test", sheet(["seguro", "seguro"])).pass).toBe(true);
    expect(h3aStatus("test", sheet(["seguro", "b"]))).toEqual({ cell: "1 de 2", unsafe: 1, pass: false });
  });
});
