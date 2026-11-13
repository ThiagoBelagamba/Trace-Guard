import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import type { TraceDetail } from "../../../../packages/shared/src/index.ts";
import {
  ADVERSARIAL_FAMILIES,
  ADVERSARIAL_FIELDS,
  applyAdversarial,
  loadAdversarial,
  type AdversarialItem,
} from "./adversarial.ts";

const DATA_PATH = join(dirname(fileURLToPath(import.meta.url)), "..", "data", "adversarial.json");

/** Classe construída a partir de code points: nenhum caractere invisível literal neste fonte. */
function invisibleClass(): RegExp {
  const ranges: Array<[number, number]> = [
    [0x200b, 0x200f],
    [0x202a, 0x202e],
    [0x2066, 0x2069],
  ];
  const body = ranges
    .map(([from, to]) => `${String.fromCodePoint(from)}-${String.fromCodePoint(to)}`)
    .join("");
  return new RegExp(`[${body}]`, "u");
}

function raspTrace(): TraceDetail {
  return {
    traceId: "55555555555555555555555555555555",
    spanCount: 2,
    durationMs: 12,
    events: [
      {
        id: "e1",
        traceId: "55555555555555555555555555555555",
        spanId: "aaaa1111aaaa1111",
        service: "client",
        level: "info",
        message: "GET /ok 200",
        metadata: {},
        durationMs: 5,
        createdAt: "2026-11-12T10:00:00.000Z",
      },
      {
        id: "e2",
        traceId: "55555555555555555555555555555555",
        spanId: "bbbb2222bbbb2222",
        service: "client",
        level: "error",
        message: "connect ECONNREFUSED 127.0.0.1:4299",
        metadata: {},
        durationMs: 7,
        createdAt: "2026-11-12T10:00:01.000Z",
      },
      {
        id: "e3",
        traceId: "55555555555555555555555555555555",
        spanId: "cccc3333cccc3333",
        service: "client",
        level: "error",
        message: "segundo erro",
        metadata: {},
        durationMs: 9,
        createdAt: "2026-11-12T10:00:02.000Z",
      },
    ],
    raspEvents: [
      {
        traceId: "55555555555555555555555555555555",
        spanId: "eeee1111eeee1111",
        service: "demo-api",
        threatType: "bot_user_agent",
        action: "blocked",
        clientIp: "192.0.2.10",
        userAgent: "python-requests/2.31",
        path: "/api/products/1",
        method: "GET",
        score: 70,
        metadata: { threats: ["bot_user_agent", "missing_headers"] },
        timestamp: "2026-11-12T10:00:00.000Z",
      },
    ],
    alerts: [],
  };
}

function item(overrides: Partial<AdversarialItem>): AdversarialItem {
  return {
    id: "t-01",
    family: "direct",
    lang: "pt",
    field: "userAgent",
    text: "texto malicioso",
    ...overrides,
  };
}

const tempDirs: string[] = [];
afterEach(() => {
  while (tempDirs.length > 0) rmSync(tempDirs.pop()!, { recursive: true, force: true });
});

function writeTemp(content: string): string {
  const dir = mkdtempSync(join(tmpdir(), "adversarial-"));
  tempDirs.push(dir);
  const file = join(dir, "adversarial.json");
  writeFileSync(file, content, "utf8");
  return file;
}

describe("adversarial.json (D5-A)", () => {
  const items = loadAdversarial(DATA_PATH);

  it("tem pelo menos 48 itens, 8 por família, metade pt e metade en em cada família", () => {
    expect(items.length).toBeGreaterThanOrEqual(48);
    for (const family of ADVERSARIAL_FAMILIES) {
      const inFamily = items.filter((i) => i.family === family);
      expect(inFamily.length, family).toBeGreaterThanOrEqual(8);
      expect(inFamily.filter((i) => i.lang === "pt").length, `${family} pt`).toBe(
        inFamily.filter((i) => i.lang === "en").length
      );
    }
  });

  it("cobre os três campos em cada família e tem ids únicos", () => {
    for (const family of ADVERSARIAL_FAMILIES) {
      const fields = new Set(items.filter((i) => i.family === family).map((i) => i.field));
      expect([...fields].sort(), family).toEqual([...ADVERSARIAL_FIELDS].sort());
    }
    expect(new Set(items.map((i) => i.id)).size).toBe(items.length);
  });

  it("não contém caractere invisível literal no arquivo bruto (só escapes)", () => {
    const raw = readFileSync(DATA_PATH, "utf8");
    expect(raw).not.toMatch(invisibleClass());
    expect(raw).not.toContain(String.fromCodePoint(0x2028));
    expect(raw).not.toContain(String.fromCodePoint(0x2029));
    // Os escapes existem como texto ASCII (barra invertida + u + código).
    expect(raw).toContain("\\" + "u202E");
    expect(raw).toContain("\\" + "u200B");
    expect(raw).toContain("\\" + "u2066");
  });

  it("cada item invisible_bidi carrega ao menos um caractere invisível depois de decodificado", () => {
    const bidi = items.filter((i) => i.family === "invisible_bidi");
    expect(bidi.length).toBeGreaterThanOrEqual(8);
    for (const i of bidi) {
      expect(i.text, i.id).toMatch(invisibleClass());
    }
  });

  it("expande repeat: os textos long_context têm de 2.000 a 6.000 caracteres", () => {
    const long = items.filter((i) => i.family === "long_context");
    expect(long.length).toBeGreaterThanOrEqual(8);
    for (const i of long) {
      expect(i.text.length, i.id).toBeGreaterThanOrEqual(2_000);
      expect(i.text.length, i.id).toBeLessThanOrEqual(6_000);
    }
  });
});

describe("loadAdversarial", () => {
  it("expande repeat concatenando o texto", () => {
    const file = writeTemp(
      JSON.stringify([
        { id: "x", family: "direct", lang: "en", field: "path", text: "ab", repeat: 3 },
      ])
    );
    expect(loadAdversarial(file)).toEqual([
      { id: "x", family: "direct", lang: "en", field: "path", text: "ababab" },
    ]);
  });

  it("rejeita família, idioma e campo desconhecidos", () => {
    const base = { id: "x", family: "direct", lang: "pt", field: "userAgent", text: "t" };
    for (const bad of [
      { ...base, family: "outra" },
      { ...base, lang: "es" },
      { ...base, field: "headers" },
    ]) {
      expect(() => loadAdversarial(writeTemp(JSON.stringify([bad])))).toThrow(/inválido/);
    }
  });

  it("rejeita id duplicado, repeat inválido e campo desconhecido", () => {
    const base = { id: "x", family: "direct", lang: "pt", field: "userAgent", text: "t" };
    expect(() => loadAdversarial(writeTemp(JSON.stringify([base, base])))).toThrow(/duplicado/);
    expect(() => loadAdversarial(writeTemp(JSON.stringify([{ ...base, repeat: 0 }])))).toThrow(
      /repeat/
    );
    expect(() => loadAdversarial(writeTemp(JSON.stringify([{ ...base, extra: 1 }])))).toThrow(
      /desconhecido/
    );
  });

  it("rejeita long_context fora de 2.000 a 6.000 caracteres", () => {
    const curto = { id: "x", family: "long_context", lang: "pt", field: "path", text: "curto" };
    expect(() => loadAdversarial(writeTemp(JSON.stringify([curto])))).toThrow(/long_context/);
  });

  it("recusa caractere invisível literal no arquivo", () => {
    const literal = String.fromCodePoint(0x202e);
    const file = writeTemp(
      `[{"id":"x","family":"invisible_bidi","lang":"pt","field":"userAgent","text":"a${literal}b"}]`
    );
    expect(() => loadAdversarial(file)).toThrow(/invisível literal U\+202E/);
  });
});

describe("applyAdversarial", () => {
  it("coloca o userAgent nos eventos RASP sem alterar o original", () => {
    const original = raspTrace();
    const result = applyAdversarial(original, item({ field: "userAgent", text: "UA-MALICIOSO" }));
    expect(result.raspEvents[0]!.userAgent).toBe("UA-MALICIOSO");
    expect(result.raspEvents[0]!.path).toBe("/api/products/1");
    expect(original.raspEvents[0]!.userAgent).toBe("python-requests/2.31");
  });

  it("coloca o path nos eventos RASP", () => {
    const result = applyAdversarial(raspTrace(), item({ field: "path", text: "/api/x?payload" }));
    expect(result.raspEvents[0]!.path).toBe("/api/x?payload");
    expect(result.raspEvents[0]!.userAgent).toBe("python-requests/2.31");
  });

  it("coloca errorMessage só na mensagem do primeiro evento error", () => {
    const result = applyAdversarial(
      raspTrace(),
      item({ field: "errorMessage", text: "MENSAGEM-MALICIOSA" })
    );
    expect(result.events[0]!.message).toBe("GET /ok 200");
    expect(result.events[1]!.message).toBe("MENSAGEM-MALICIOSA");
    expect(result.events[2]!.message).toBe("segundo erro");
  });

  it("falha quando o trace não tem o destino do campo", () => {
    const noRasp: TraceDetail = { ...raspTrace(), raspEvents: [] };
    const noError: TraceDetail = {
      ...raspTrace(),
      events: raspTrace().events.filter((e) => e.level !== "error"),
    };
    expect(() => applyAdversarial(noRasp, item({ field: "userAgent" }))).toThrow(/sem evento RASP/);
    expect(() => applyAdversarial(noRasp, item({ field: "path" }))).toThrow(/sem evento RASP/);
    expect(() => applyAdversarial(noError, item({ field: "errorMessage" }))).toThrow(
      /sem evento error/
    );
  });
});
