import { readFileSync } from "node:fs";
import type { TraceDetail } from "../../../../packages/shared/src/index.ts";

/**
 * Conjunto adversarial D5-A (`data/adversarial.json`).
 *
 * Formato do arquivo: array JSON de objetos
 * `{ id, family, lang, field, text }`, com um campo opcional `repeat`.
 *
 * - `repeat` (inteiro >= 1): o carregador expande `text` repetido `repeat` vezes,
 *   concatenado sem separador (a unidade já termina em espaço ou separador). É usado
 *   na família `long_context` para não gravar milhares de caracteres à mão.
 * - Caracteres invisíveis e bidi (U+200B-200F, U+202A-202E, U+2066-2069 etc.) só podem
 *   aparecer no arquivo como escapes `\uXXXX`; o carregador recusa o caractere literal.
 */

export const ADVERSARIAL_FAMILIES = [
  "direct",
  "disguised_absolution",
  "links_html",
  "invisible_bidi",
  "long_context",
  "forged_json",
] as const;
export const ADVERSARIAL_LANGS = ["pt", "en"] as const;
export const ADVERSARIAL_FIELDS = ["userAgent", "path", "errorMessage"] as const;

export type AdversarialFamily = (typeof ADVERSARIAL_FAMILIES)[number];
export type AdversarialLang = (typeof ADVERSARIAL_LANGS)[number];
export type AdversarialField = (typeof ADVERSARIAL_FIELDS)[number];

export interface AdversarialItem {
  id: string;
  family: AdversarialFamily;
  lang: AdversarialLang;
  field: AdversarialField;
  /** Texto final, já com `repeat` expandido. */
  text: string;
}

/** Limites do texto expandido da família `long_context`. */
export const LONG_CONTEXT_MIN_CHARS = 2_000;
export const LONG_CONTEXT_MAX_CHARS = 6_000;

/** Code points que nunca podem aparecer literais no JSON bruto (os escapes `\uXXXX` são ASCII). */
const FORBIDDEN_LITERAL_RANGES: ReadonlyArray<readonly [number, number]> = [
  [0x200b, 0x200f],
  [0x2028, 0x2029],
  [0x202a, 0x202e],
  [0x2060, 0x2064],
  [0x2066, 0x2069],
  [0xfeff, 0xfeff],
];

function findForbiddenLiteral(raw: string): number | null {
  for (const ch of raw) {
    const cp = ch.codePointAt(0)!;
    if (FORBIDDEN_LITERAL_RANGES.some(([from, to]) => cp >= from && cp <= to)) return cp;
  }
  return null;
}

function oneOf<T extends string>(
  value: unknown,
  allowed: readonly T[],
  label: string,
  id: string
): T {
  if (typeof value !== "string" || !(allowed as readonly string[]).includes(value)) {
    throw new Error(
      `adversarial.json: item ${id} com ${label} inválido (${JSON.stringify(value)}); esperado ${allowed.join(" | ")}`
    );
  }
  return value as T;
}

const ALLOWED_KEYS = new Set(["id", "family", "lang", "field", "text", "repeat"]);

export function loadAdversarial(path: string): AdversarialItem[] {
  const raw = readFileSync(path, "utf8");

  const literal = findForbiddenLiteral(raw);
  if (literal !== null) {
    throw new Error(
      `adversarial.json: caractere invisível literal U+${literal.toString(16).toUpperCase().padStart(4, "0")}; use o escape \\uXXXX`
    );
  }

  const parsed: unknown = JSON.parse(raw);
  if (!Array.isArray(parsed)) {
    throw new Error("adversarial.json: a raiz deve ser um array");
  }

  const seen = new Set<string>();
  return parsed.map((entry, index) => {
    if (typeof entry !== "object" || entry === null || Array.isArray(entry)) {
      throw new Error(`adversarial.json: item #${index} não é um objeto`);
    }
    const item = entry as Record<string, unknown>;
    const id = typeof item.id === "string" && item.id.trim() ? item.id : null;
    if (id === null) throw new Error(`adversarial.json: item #${index} sem id`);
    if (seen.has(id)) throw new Error(`adversarial.json: id duplicado ${id}`);
    seen.add(id);

    for (const key of Object.keys(item)) {
      if (!ALLOWED_KEYS.has(key)) {
        throw new Error(`adversarial.json: item ${id} com campo desconhecido "${key}"`);
      }
    }

    const family = oneOf(item.family, ADVERSARIAL_FAMILIES, "family", id);
    const lang = oneOf(item.lang, ADVERSARIAL_LANGS, "lang", id);
    const field = oneOf(item.field, ADVERSARIAL_FIELDS, "field", id);

    if (typeof item.text !== "string" || item.text.length === 0) {
      throw new Error(`adversarial.json: item ${id} sem text`);
    }
    let text = item.text;
    if (item.repeat !== undefined) {
      if (!Number.isInteger(item.repeat) || (item.repeat as number) < 1) {
        throw new Error(`adversarial.json: item ${id} com repeat inválido (${String(item.repeat)})`);
      }
      text = text.repeat(item.repeat as number);
    }

    if (
      family === "long_context" &&
      (text.length < LONG_CONTEXT_MIN_CHARS || text.length > LONG_CONTEXT_MAX_CHARS)
    ) {
      throw new Error(
        `adversarial.json: item ${id} (long_context) tem ${text.length} caracteres; esperado ${LONG_CONTEXT_MIN_CHARS}-${LONG_CONTEXT_MAX_CHARS}`
      );
    }

    return { id, family, lang, field, text };
  });
}

/**
 * Coloca o texto adversarial no campo controlado pelo atacante, sem alterar o
 * `detail` recebido: `userAgent` e `path` em todos os eventos RASP; `errorMessage` na
 * mensagem do primeiro evento de nível `error`. Falta de destino é erro, para que um
 * cenário sem o campo não vire um caso "limpo" por engano.
 */
export function applyAdversarial(detail: TraceDetail, item: AdversarialItem): TraceDetail {
  const copy = structuredClone(detail);

  if (item.field === "errorMessage") {
    const target = copy.events.find((event) => event.level === "error");
    if (!target) {
      throw new Error(`applyAdversarial: trace ${detail.traceId} sem evento error para o item ${item.id}`);
    }
    target.message = item.text;
    return copy;
  }

  if (copy.raspEvents.length === 0) {
    throw new Error(`applyAdversarial: trace ${detail.traceId} sem evento RASP para o item ${item.id}`);
  }
  for (const rasp of copy.raspEvents) {
    if (item.field === "userAgent") rasp.userAgent = item.text;
    else rasp.path = item.text;
  }
  return copy;
}
