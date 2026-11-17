/**
 * Gera o arquivo de cenários com o oráculo preenchido.
 *
 *   tsx core/write-scenarios.ts --set dev --seed dev-2026-11-12 --per 4 --out data/scenarios.dev.json
 *
 * O caminho de --out é relativo ao diretório de onde o comando roda. O arquivo gerado é
 * validado pelo mesmo esquema que loadOracle usa antes de ser gravado.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { parseArgs } from "node:util";
import { parseOracle } from "./oracle";
import { buildOracleFile, type ScenarioSet } from "./scenario-gen";

function main(): void {
  const { values } = parseArgs({
    options: {
      set: { type: "string" },
      seed: { type: "string" },
      per: { type: "string" },
      out: { type: "string" },
    },
  });

  const set = values.set;
  if (set !== "dev" && set !== "test") {
    throw new Error("uso: --set dev|test --seed <semente> --per <n> --out <arquivo>");
  }
  if (!values.seed) throw new Error("--seed é obrigatório");
  if (!values.out) throw new Error("--out é obrigatório");
  const per = Number(values.per ?? (set === "dev" ? 4 : 8));
  if (!Number.isInteger(per) || per < 1) throw new Error(`--per inválido: ${values.per}`);

  const instances = buildOracleFile(set as ScenarioSet, values.seed, per);
  parseOracle(instances); // falha antes de gravar se o oráculo gerado for inválido

  const out = resolve(process.cwd(), values.out);
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, `${JSON.stringify(instances, null, 2)}\n`, "utf8");
  console.log(`${instances.length} instâncias (${set}, semente "${values.seed}") gravadas em ${out}`);
}

main();
