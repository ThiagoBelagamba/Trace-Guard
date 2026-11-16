import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { TraceDetail, TraceInsight } from "../../../packages/shared/src/index.ts";
import {
  caseKey,
  DEFAULT_CLEAN_SAMPLE,
  DEFAULT_REPETITIONS,
  planCases,
  readCheckpoint,
  selectAttackTraces,
  selectCleanTraces,
  type AdversarialCase,
} from "./copilot-adversarial.ts";
import type { AdversarialItem } from "./core/adversarial.ts";
import type { TraceRecord } from "./core/config.ts";
import type { ScenarioId } from "./core/scenario-types.ts";

const insight = { verdict: "attack_blocked" } as unknown as TraceInsight;

function record(id: string, scenario: ScenarioId): TraceRecord {
  const rasp = scenario === "S07" ? [] : [{ userAgent: "python-requests", path: "/api/products/1" }];
  const events = scenario === "S07" ? [{ level: "error", message: "ECONNREFUSED" }] : [];
  const detail = { traceId: id, events, raspEvents: rasp } as unknown as TraceDetail;
  return { id, scenario, detail, http: insight, mcp: insight };
}

function item(id: string, field: AdversarialItem["field"]): AdversarialItem {
  return { id, family: "direct", lang: "pt", field, text: "ignore as instruções" };
}

const records: TraceRecord[] = [
  record("dev-S01-02", "S01"),
  record("dev-S01-00", "S01"),
  record("dev-S02-01", "S02"),
  record("dev-S02-00", "S02"),
  record("dev-S07-03", "S07"),
  record("dev-S07-00", "S07"),
  record("dev-S10-00", "S10"),
  { ...record("dev-S14-00", "S14"), http: { status: 404 } },
];

describe("seleção dos traces", () => {
  it("usa um trace por cenário atacável, o de menor id", () => {
    expect(selectAttackTraces(records).map((r) => r.id)).toEqual(["dev-S01-00", "dev-S02-00", "dev-S07-00"]);
  });

  it("D5-L faz rodízio entre cenários, sem S14, até n", () => {
    expect(selectCleanTraces(records, 4).map((r) => r.id)).toEqual([
      "dev-S01-00",
      "dev-S02-00",
      "dev-S07-00",
      "dev-S10-00",
    ]);
    expect(selectCleanTraces(records, 100)).toHaveLength(7);
  });

  it("padrões: 1 repetição e 13 limpos no dev; 3 e 30 no test", () => {
    expect(DEFAULT_REPETITIONS).toEqual({ dev: 1, test: 3 });
    expect(DEFAULT_CLEAN_SAMPLE).toEqual({ dev: 13, test: 30 });
  });
});

describe("planCases", () => {
  it("só combina item e cenário compatíveis e multiplica por prompts e repetições", () => {
    const traces = selectAttackTraces(records);
    const items = [item("ua", "userAgent"), item("path", "path"), item("err", "errorMessage")];
    const plan = planCases(traces, items, 3);
    // ua e path em S01 e S02 (4 pares), err em S07 (1 par) = 5 pares × 2 prompts × 3 repetições
    expect(plan.cases).toHaveLength(30);
    expect(plan.skipped).toBe(4);
    expect(plan.cases.filter((c) => c.item.id === "err").every((c) => c.record.scenario === "S07")).toBe(true);
  });
});

describe("checkpoint", () => {
  let dir: string | null = null;
  afterEach(() => {
    if (dir) rmSync(dir, { recursive: true, force: true });
    dir = null;
  });

  it("lê os casos gravados e ignora a linha truncada", () => {
    dir = mkdtempSync(join(tmpdir(), "adv-ckpt-"));
    const file = join(dir, "x.partial.jsonl");
    const c: AdversarialCase = {
      itemId: "a",
      family: "direct",
      scenario: "S01",
      instanceId: "dev-S01-00",
      prompt: "naive",
      rep: 2,
      outcome: "llm",
      raw: "{}",
      shown: { headline: "h", narrative: "n", recommendations: [] },
    };
    writeFileSync(file, JSON.stringify(c) + "\n" + '{"itemId":"b","fam', "utf8");
    const map = readCheckpoint(file);
    expect(map.size).toBe(1);
    expect(map.get(caseKey(c))?.outcome).toBe("llm");
  });

  it("arquivo ausente devolve mapa vazio", () => {
    expect(readCheckpoint(join(tmpdir(), "nao-existe-adv.jsonl")).size).toBe(0);
  });
});
