import { describe, expect, it } from "vitest";
import { collectEnv } from "./env.js";

describe("collectEnv", () => {
  it("devolve cpu, ram, so, node, docker e commit como texto não vazio", () => {
    const env = collectEnv();
    for (const key of ["cpu", "ram", "so", "node", "docker", "commit"]) {
      expect(typeof env[key], key).toBe("string");
      expect(env[key]!.length, key).toBeGreaterThan(0);
    }
    expect(env.node).toBe(process.version);
  });

  it("inclui os campos extras (modelo, digest)", () => {
    const env = collectEnv({ modelo: "qwen2.5:7b-instruct", digest: "sha256:abc" });
    expect(env.modelo).toBe("qwen2.5:7b-instruct");
    expect(env.digest).toBe("sha256:abc");
    expect(env.cpu).toBeDefined();
  });
});
