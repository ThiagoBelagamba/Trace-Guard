import { describe, expect, it } from "vitest";
import { readDemoEnv } from "./env.ts";

describe("readDemoEnv", () => {
  it("usa os padrões locais quando nada está definido", () => {
    expect(readDemoEnv({})).toEqual({
      apiUrl: "http://localhost:3001",
      demoApiUrl: "http://localhost:4000",
      apiKey: undefined,
      uptimeHost: "localhost",
    });
  });

  it("remove a barra final das URLs", () => {
    const env = readDemoEnv({
      TRACEGUARD_API_URL: "http://10.0.0.5:3001/",
      DEMO_API_URL: "http://10.0.0.5:4000/",
    });
    expect(env.apiUrl).toBe("http://10.0.0.5:3001");
    expect(env.demoApiUrl).toBe("http://10.0.0.5:4000");
  });

  it("ignora API_KEY em branco e cai para TRACEGUARD_API_KEY", () => {
    expect(readDemoEnv({ API_KEY: "  ", TRACEGUARD_API_KEY: "k2" }).apiKey).toBe("k2");
  });

  it("dá preferência a API_KEY sobre TRACEGUARD_API_KEY", () => {
    expect(readDemoEnv({ API_KEY: "k1", TRACEGUARD_API_KEY: "k2" }).apiKey).toBe("k1");
  });

  it("aceita DEMO_UPTIME_HOST para backend no Docker", () => {
    expect(readDemoEnv({ DEMO_UPTIME_HOST: "host.docker.internal" }).uptimeHost).toBe(
      "host.docker.internal"
    );
  });
});
