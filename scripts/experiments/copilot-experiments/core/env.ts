import { execFileSync } from "node:child_process";
import os from "node:os";

const UNAVAILABLE = "indisponível";

function run(command: string, args: string[]): string {
  try {
    const out = execFileSync(command, args, {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
      timeout: 10_000,
    }).trim();
    return out || UNAVAILABLE;
  } catch {
    return UNAVAILABLE;
  }
}

/** Ambiente da execução, para o registro do experimento. `extra` traz modelo, digest etc. */
export function collectEnv(extra: Record<string, string> = {}): Record<string, string> {
  const cpus = os.cpus();
  const model = cpus[0]?.model?.trim() ?? UNAVAILABLE;
  return {
    cpu: `${model} (${cpus.length} núcleos)`,
    ram: `${(os.totalmem() / 1024 ** 3).toFixed(1)} GB`,
    so: `${os.type()} ${os.release()}`,
    node: process.version,
    docker: run("docker", ["--version"]),
    commit: run("git", ["rev-parse", "HEAD"]),
    ...extra,
  };
}
