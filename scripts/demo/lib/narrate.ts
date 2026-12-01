export interface NarratorOptions {
  color?: boolean;
  write?: (line: string) => void;
  now?: () => number;
}

export interface Narrator {
  title(name: string, subtitle: string): void;
  step(text: string): void;
  info(text: string): void;
  look(where: string): void;
  ok(text: string): void;
  warn(text: string): void;
  fail(text: string): void;
  summary(rows: Array<[label: string, value: string | number]>): void;
  traces(rows: Array<{ label: string; traceId: string }>): void;
}

export function formatElapsed(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const mm = String(Math.floor(total / 60)).padStart(2, "0");
  const ss = String(total % 60).padStart(2, "0");
  return `${mm}:${ss}`;
}

const CODES = {
  bold: "1",
  dim: "2",
  red: "31",
  green: "32",
  yellow: "33",
  cyan: "36",
} as const;

type Style = keyof typeof CODES;

function defaultColor(): boolean {
  return Boolean(process.stdout.isTTY) && !process.env.NO_COLOR;
}

export function createNarrator(opts: NarratorOptions = {}): Narrator {
  const color = opts.color ?? defaultColor();
  const write = opts.write ?? ((line: string) => process.stdout.write(`${line}\n`));
  const now = opts.now ?? Date.now;
  const start = now();
  let stepCount = 0;

  const paint = (style: Style, text: string) =>
    color ? `\u001b[${CODES[style]}m${text}\u001b[0m` : text;
  const clock = () => paint("dim", `[${formatElapsed(now() - start)}]`);

  return {
    title(name, subtitle) {
      const rule = "─".repeat(Math.max(name.length, subtitle.length) + 4);
      write("");
      write(paint("cyan", rule));
      write(`  ${paint("bold", name)}`);
      write(`  ${paint("dim", subtitle)}`);
      write(paint("cyan", rule));
    },
    step(text) {
      stepCount += 1;
      write("");
      write(`${clock()} ${paint("bold", `${stepCount}. ${text}`)}`);
    },
    info(text) {
      write(`        ${text}`);
    },
    look(where) {
      write(`        ${paint("cyan", `→ No dashboard: ${where}`)}`);
    },
    ok(text) {
      write(`        ${paint("green", `✓ ${text}`)}`);
    },
    warn(text) {
      write(`        ${paint("yellow", `! ${text}`)}`);
    },
    fail(text) {
      write("");
      write(`${clock()} ${paint("red", `✗ ${text}`)}`);
    },
    summary(rows) {
      const width = Math.max(...rows.map(([label]) => label.length), 0);
      write("");
      write(paint("bold", "  Resumo"));
      for (const [label, value] of rows) {
        write(`    ${label.padEnd(width)}  ${paint("bold", String(value))}`);
      }
    },
    traces(rows) {
      const width = Math.max(...rows.map((row) => row.label.length), 0);
      write("");
      write(paint("bold", "  Traces para abrir no dashboard"));
      for (const row of rows) {
        write(`    ${row.label.padEnd(width)}  ${paint("cyan", row.traceId)}`);
      }
    },
  };
}
