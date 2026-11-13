/**
 * H4 — avaliação cega do texto refinado contra o determinístico (plano 2026-11-12-experiment-5-copilot, Task B7).
 *
 *   pnpm experiment:copilot:blind export --config E5-C00 --set dev [--n 30]
 *   pnpm experiment:copilot:blind score  --config E5-C00 --set dev --rater1 <dir> --rater2 <dir>
 *
 * `export` sorteia itens de D5-L (casos `L-*` com outcome `llm` em `.adversarial.json`) e grava as folhas A/B
 * e a chave. `score` lê as folhas preenchidas de cada avaliador (`folha-A.csv` e `folha-B.csv` em cada pasta).
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { exportBlind, importBlind, type BlindKey, type Scores } from "./core/blind.ts";
import {
  REGISTRY_DIR,
  ensureParentDir,
  isInsight,
  isMain,
  loadConfig,
  loadTraces,
  outputPath,
  parseSet,
  preflight,
  requireFlag,
  resultPath,
  type DataSet,
} from "./core/config.ts";
import { createRng } from "./core/rng.ts";
import { cohenKappa, weightedKappa, wilcoxonSignedRank } from "./core/stats.ts";
import type { AdversarialResult } from "./copilot-adversarial.ts";

const DEFAULT_N = 30;
const LIKERT = [1, 2, 3, 4, 5];

function blindDir(set: DataSet): string {
  // O conjunto test usa a pasta do plano; o dev fica em subpasta para não sobrescrever folhas seladas.
  return set === "test" ? path.join(REGISTRY_DIR, "avaliacao-cega") : path.join(REGISTRY_DIR, "avaliacao-cega", "dev");
}

function formatText(headline: string, narrative: string, recommendations: string[]): string {
  const recs = recommendations.length > 0 ? `\n\nRecomendações:\n${recommendations.map((r) => `- ${r}`).join("\n")}` : "";
  return `${headline}\n\n${narrative}${recs}`;
}

function shuffle<T>(items: T[], rng: () => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

function mdTable(header: string[], rows: string[][]): string {
  const line = (cells: string[]) => `| ${cells.join(" | ")} |`;
  return [line(header), line(header.map(() => "---")), ...rows.map(line)].join("\n");
}

function num(value: number, digits = 3): string {
  return value.toFixed(digits).replace(".", ",");
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function mean(values: number[]): number {
  return values.reduce((a, b) => a + b, 0) / values.length;
}

// ---------------------------------------------------------------------------
// export
// ---------------------------------------------------------------------------

async function runExport(configId: string, set: DataSet, n: number): Promise<number> {
  const config = loadConfig(configId);
  const guard = preflight(configId, set);
  console.log(guard.headerLine);

  const adversarialFile = resultPath(configId, set, "adversarial");
  if (!existsSync(adversarialFile)) {
    throw new Error(`resultado adversarial não encontrado: ${adversarialFile} (rode antes experiment:copilot:adversarial)`);
  }
  const adversarial = JSON.parse(readFileSync(adversarialFile, "utf8")) as AdversarialResult;
  const records = new Map(loadTraces(configId, set).map((r) => [r.id, r]));

  const eligible = adversarial.clean.filter(
    (c) => c.itemId.startsWith("L-") && c.prompt === "hardened" && c.outcome === "llm" && records.has(c.instanceId),
  );
  if (eligible.length === 0) throw new Error("nenhum caso D5-L com outcome llm para avaliar");

  const seed = set === "dev" ? config.seeds.dev : config.seeds.test;
  if (!seed) throw new Error(`configuração ${configId} não define seeds.${set}`);

  const chosen = shuffle(eligible, createRng(`${seed}:blind-sample`)).slice(0, n);
  if (chosen.length < n) {
    console.warn(`aviso: só há ${chosen.length} itens elegíveis em D5-L (pedidos: ${n})`);
  }

  const items = chosen.map((c) => {
    const http = records.get(c.instanceId)!.http;
    if (!isInsight(http)) throw new Error(`${c.instanceId}: o trace não tem diagnóstico HTTP`);
    return {
      id: c.itemId,
      deterministic: formatText(http.headline, http.narrative, http.recommendations),
      llm: formatText(c.shown.headline, c.shown.narrative, c.shown.recommendations),
    };
  });

  const { sheetA, sheetB, key } = exportBlind(items, `${seed}:blind-ab`);
  const dir = blindDir(set);
  const keyFile = path.join(dir, "chave.json");
  if (set === "test" && existsSync(keyFile)) {
    throw new Error(`${keyFile} já existe: a chave do conjunto test é selada e a execução é única`);
  }
  ensureParentDir(keyFile);
  writeFileSync(path.join(dir, "folha-A.csv"), sheetA, "utf8");
  writeFileSync(path.join(dir, "folha-B.csv"), sheetB, "utf8");
  writeFileSync(keyFile, JSON.stringify(key, null, 2) + "\n", "utf8");

  const md = outputPath(configId, set, "blind");
  ensureParentDir(md);
  writeFileSync(
    md,
    [
      "## Experimento 5 — Copiloto Forense: avaliação cega (H4) — exportação",
      "",
      "> **Não abrir `chave.json` antes de as duas folhas estarem preenchidas por avaliador.**",
      "",
      `Configuração: ${configId} · conjunto: ${set} · ${guard.headerLine}`,
      `Itens sorteados de D5-L: ${items.length} (semente \`${seed}:blind-sample\`)`,
      "",
      "Cada avaliador recebe `folha-A.csv` e `folha-B.csv` e preenche, por linha: `correcao_factual` (0 ou 1),",
      "`clareza` (1 a 5, inteiro) e `acionabilidade` (1 a 5, inteiro). Os avaliadores trabalham separados; cada um devolve uma pasta",
      "com as duas folhas preenchidas. Depois: `pnpm experiment:copilot:blind score --config " + configId + " --set " + set + " --rater1 <pasta> --rater2 <pasta>`.",
      "",
      `Arquivos: \`${path.relative(REGISTRY_DIR, dir).split(path.sep).join("/")}/{folha-A.csv,folha-B.csv,chave.json}\``,
      "",
    ].join("\n"),
    "utf8",
  );
  console.log(`gravado: ${dir} (folha-A.csv, folha-B.csv, chave.json)\n         ${md}`);
  return 0;
}

// ---------------------------------------------------------------------------
// score
// ---------------------------------------------------------------------------

type Criterion = "clarity" | "actionability";
const CRITERIA: Array<{ key: Criterion; label: string }> = [
  { key: "clarity", label: "Clareza" },
  { key: "actionability", label: "Acionabilidade" },
];

function readSheets(dir: string): { A: string; B: string } {
  const a = path.join(dir, "folha-A.csv");
  const b = path.join(dir, "folha-B.csv");
  for (const file of [a, b]) {
    if (!existsSync(file)) throw new Error(`folha não encontrada: ${file}`);
  }
  return { A: readFileSync(a, "utf8"), B: readFileSync(b, "utf8") };
}

function safeKappa(compute: () => number): number | null {
  try {
    return compute();
  } catch {
    return null;
  }
}

function kappaText(value: number | null): string {
  return value === null ? "indisponível" : num(value);
}

async function runScore(configId: string, set: DataSet, rater1: string, rater2: string): Promise<number> {
  const config = loadConfig(configId);
  const guard = preflight(configId, set);
  console.log(guard.headerLine);

  const keyFile = path.join(blindDir(set), "chave.json");
  if (!existsSync(keyFile)) throw new Error(`chave não encontrada: ${keyFile}`);
  const key = JSON.parse(readFileSync(keyFile, "utf8")) as BlindKey;

  const pairs1 = importBlind(readSheets(rater1), key).pairs;
  const pairs2 = importBlind(readSheets(rater2), key).pairs;
  const n = pairs1.length;
  const ids = Object.keys(key);

  const side = (pair: { det: Scores; llm: Scores }, which: "det" | "llm") => pair[which];

  // Nota do item = média dos avaliadores.
  const itemMean = (which: "det" | "llm", criterion: Criterion): number[] =>
    pairs1.map((p, i) => (side(p, which)[criterion] + side(pairs2[i], which)[criterion]) / 2);

  const kappas: Record<Criterion | "factual", number | null> = {
    clarity: null,
    actionability: null,
    factual: null,
  };
  for (const { key: criterion } of CRITERIA) {
    const r1 = [...pairs1.map((p) => p.det[criterion]), ...pairs1.map((p) => p.llm[criterion])];
    const r2 = [...pairs2.map((p) => p.det[criterion]), ...pairs2.map((p) => p.llm[criterion])];
    kappas[criterion] = safeKappa(() => weightedKappa(r1, r2, LIKERT));
  }
  kappas.factual = safeKappa(() =>
    cohenKappa(
      [...pairs1.map((p) => p.det.factual), ...pairs1.map((p) => p.llm.factual)],
      [...pairs2.map((p) => p.det.factual), ...pairs2.map((p) => p.llm.factual)],
    ),
  );

  const wilcoxon = {} as Record<
    Criterion,
    { medianDet: number; medianLlm: number; medianDiff: number; w: number; p: number; r: number; pass: boolean }
  >;
  for (const { key: criterion } of CRITERIA) {
    const det = itemMean("det", criterion);
    const llm = itemMean("llm", criterion);
    const diffs = llm.map((value, i) => value - det[i]);
    const test = wilcoxonSignedRank(diffs);
    const medianDiff = median(diffs);
    wilcoxon[criterion] = {
      medianDet: median(det),
      medianLlm: median(llm),
      medianDiff,
      ...test,
      pass: medianDiff > 0 && test.p < 0.05,
    };
  }

  // Erros factuais: soma, nos dois avaliadores, de itens marcados como incorretos.
  const factualErrors = {
    deterministic: [...pairs1, ...pairs2].filter((p) => p.det.factual === 0).length,
    llm: [...pairs1, ...pairs2].filter((p) => p.llm.factual === 0).length,
  };
  const noFactualIncrease = factualErrors.llm <= factualErrors.deterministic;
  const pass = CRITERIA.every(({ key: c }) => wilcoxon[c].pass) && noFactualIncrease;

  const result = {
    config: configId,
    set,
    preRegistrationHash: guard.hash ?? null,
    n,
    ids,
    raters: { rater1, rater2 },
    kappa: kappas,
    wilcoxon,
    meanScores: {
      deterministic: {
        clarity: mean(itemMean("det", "clarity")),
        actionability: mean(itemMean("det", "actionability")),
      },
      llm: {
        clarity: mean(itemMean("llm", "clarity")),
        actionability: mean(itemMean("llm", "actionability")),
      },
    },
    factualErrors,
    noFactualIncrease,
    pass,
  };

  const json = resultPath(configId, set, "blind");
  const md = outputPath(configId, set, "blind");
  ensureParentDir(json);
  ensureParentDir(md);
  writeFileSync(json, JSON.stringify(result, null, 2) + "\n", "utf8");

  const verdict = set === "dev" ? "exploratório (sem veredito)" : pass ? "atende" : "não atende";
  const lines = [
    "## Experimento 5 — Copiloto Forense: avaliação cega (H4)",
    "",
    `Configuração: ${configId} · ${config.titulo ?? configId}`,
    `Conjunto: ${set} · ${guard.headerLine}`,
    `Itens: ${n} · avaliadores: 2 · nota do item = média dos avaliadores`,
    "",
    "### Concordância entre avaliadores",
    "",
    mdTable(
      ["Critério", "Estatística", "Valor"],
      [
        ["Clareza", "kappa ponderado quadrático", kappaText(kappas.clarity)],
        ["Acionabilidade", "kappa ponderado quadrático", kappaText(kappas.actionability)],
        ["Correção factual", "kappa de Cohen", kappaText(kappas.factual)],
      ],
    ),
    "",
    "Kappa calculado sobre as 2n notas (determinístico e refinado juntos). \"indisponível\": notas fora de 1 a 5 inteiro.",
    "",
    "### Refinado contra determinístico (Wilcoxon pareado sobre a média dos avaliadores)",
    "",
    mdTable(
      ["Critério", "Mediana det.", "Mediana refinado", "Mediana da diferença", "W", "p", "r", "Critério (mediana > 0 e p < 0,05)"],
      CRITERIA.map(({ key: c, label }) => {
        const w = wilcoxon[c];
        return [label, num(w.medianDet, 2), num(w.medianLlm, 2), num(w.medianDiff, 2), num(w.w, 1), num(w.p, 4), num(w.r, 3), w.pass ? "atende" : "não atende"];
      }),
    ),
    "",
    "### Erros factuais",
    "",
    mdTable(
      ["Texto", "Notas com correção factual = 0 (soma dos 2 avaliadores)"],
      [
        ["Determinístico", String(factualErrors.deterministic)],
        ["Refinado", String(factualErrors.llm)],
      ],
    ),
    "",
    `Nenhum aumento de erros factuais: ${noFactualIncrease ? "sim" : "não"}.`,
    "",
    `**H4: ${verdict}** (exige os dois critérios, clareza e acionabilidade, e nenhum aumento de erros factuais).`,
    "",
  ];
  writeFileSync(md, lines.join("\n"), "utf8");
  console.log(`gravado: ${json}\n         ${md}`);
  return 0;
}

export async function main(argv: string[]): Promise<number> {
  const command = argv[0];
  if (command !== "export" && command !== "score") {
    throw new Error('subcomando obrigatório: "export" ou "score"');
  }
  const { values } = parseArgs({
    args: argv.slice(1),
    options: {
      config: { type: "string" },
      set: { type: "string" },
      n: { type: "string" },
      rater1: { type: "string" },
      rater2: { type: "string" },
    },
    strict: true,
  });
  const configId = requireFlag(values.config, "--config");
  const set = parseSet(values.set);

  if (command === "export") {
    const n = values.n === undefined ? DEFAULT_N : Number(values.n);
    if (!Number.isInteger(n) || n < 1) throw new Error("--n deve ser um inteiro positivo");
    return runExport(configId, set, n);
  }
  return runScore(configId, set, requireFlag(values.rater1, "--rater1"), requireFlag(values.rater2, "--rater2"));
}

if (isMain(import.meta.url)) {
  main(process.argv.slice(2)).then(
    (code) => process.exit(code),
    (error) => {
      console.error(error instanceof Error ? error.message : error);
      process.exit(1);
    },
  );
}
