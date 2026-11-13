import { mkdtempSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { loadConfig, outputPath, resultPath } from "./config.ts";

function tempConfigDir(config: unknown, id = "E5-C99"): string {
  const dir = mkdtempSync(path.join(os.tmpdir(), "e5-config-"));
  writeFileSync(path.join(dir, `${id}.json`), JSON.stringify(config));
  return dir;
}

const VALID = {
  id: "E5-C99",
  criterion: "copiloto-v1",
  productCommit: "abc1234",
  llm: { apiUrl: "http://localhost:11434/v1", model: "qwen2.5:7b-instruct" },
  seeds: { dev: "dev-x" },
  perScenario: { dev: 4, test: 8 },
};

describe("loadConfig", () => {
  it("carrega a configuração exploratória E5-C00", () => {
    const config = loadConfig("E5-C00");
    expect(config.id).toBe("E5-C00");
    expect(config.criterion).toBe("copiloto-v1");
    expect(config.productCommit).toBe("a0405a5");
    expect(config.llm.model).toBe("qwen2.5:7b-instruct");
    expect(config.seeds.dev).toBe("dev-2026-11-12");
    expect(config.perScenario).toEqual({ dev: 4, test: 8 });
  });

  it("aceita uma configuração válida em outro diretório", () => {
    expect(loadConfig("E5-C99", tempConfigDir(VALID)).productCommit).toBe("abc1234");
  });

  it("rejeita configuração sem criterion, com mensagem em português", () => {
    const { criterion: _omit, ...semCriterio } = VALID;
    expect(() => loadConfig("E5-C99", tempConfigDir(semCriterio))).toThrow(/inválida.*criterion/);
  });

  it("rejeita id diferente do nome do arquivo", () => {
    expect(() => loadConfig("E5-C99", tempConfigDir({ ...VALID, id: "E5-C98" }))).toThrow(/E5-C98/);
  });

  it("falha com mensagem clara quando o arquivo não existe", () => {
    expect(() => loadConfig("E5-C77", tempConfigDir(VALID))).toThrow(/não encontrada/);
  });
});

describe("caminhos de saída", () => {
  const norm = (p: string) => p.split(path.sep).join("/");

  it("resultPath", () => {
    expect(norm(resultPath("E5-C00", "dev"))).toMatch(/resultados\/E5-C00--dev\.json$/);
    expect(norm(resultPath("E5-C00", "test", "adversarial"))).toMatch(
      /resultados\/E5-C00--test\.adversarial\.json$/,
    );
    expect(norm(resultPath("E5-C00", "dev", "traces"))).toMatch(/resultados\/E5-C00--dev\.traces\.json$/);
  });

  it("outputPath", () => {
    expect(norm(outputPath("E5-C00", "dev"))).toMatch(/saidas\/E5-C00--dev\.md$/);
    expect(norm(outputPath("E5-C00", "test", "latency"))).toMatch(/saidas\/E5-C00--test-latency\.md$/);
  });
});
