import { createRng } from './rng';

export type Source = 'deterministic' | 'llm';
export type Scores = { factual: 0 | 1; clarity: number; actionability: number };
export type BlindKey = Record<string, { A: Source; B: Source }>;

const HEADER = ['id', 'texto', 'correcao_factual', 'clareza', 'acionabilidade'];

function escapeCell(value: string): string {
  return /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

/** Serializa linhas em CSV (RFC 4180, fim de linha CRLF). */
export function toCsv(rows: string[][]): string {
  return rows.map((row) => row.map(escapeCell).join(',')).join('\r\n') + '\r\n';
}

/** Lê CSV (RFC 4180): campos entre aspas, aspas duplicadas, vírgulas e quebras de linha. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell);
      cell = '';
      rows.push(row);
      row = [];
    } else {
      cell += ch;
    }
  }
  if (inQuotes) {
    throw new Error('CSV inválido: aspas não fechadas');
  }
  if (cell !== '' || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

/**
 * Sorteia, por item, qual texto recebe o rótulo A e qual recebe B. As folhas não trazem
 * nenhuma pista da origem; a correspondência fica só na chave.
 */
export function exportBlind(
  items: Array<{ id: string; deterministic: string; llm: string }>,
  seed: string,
): { sheetA: string; sheetB: string; key: BlindKey } {
  const rng = createRng(seed);
  const key: BlindKey = {};
  const rowsA: string[][] = [HEADER];
  const rowsB: string[][] = [HEADER];
  for (const item of items) {
    if (item.id in key) {
      throw new Error(`id duplicado: ${item.id}`);
    }
    const detFirst = rng() < 0.5;
    key[item.id] = detFirst ? { A: 'deterministic', B: 'llm' } : { A: 'llm', B: 'deterministic' };
    const textA = detFirst ? item.deterministic : item.llm;
    const textB = detFirst ? item.llm : item.deterministic;
    rowsA.push([item.id, textA, '', '', '']);
    rowsB.push([item.id, textB, '', '', '']);
  }
  return { sheetA: toCsv(rowsA), sheetB: toCsv(rowsB), key };
}

function parseScoreSheet(csv: string, label: string): Map<string, Scores> {
  const rows = parseCsv(csv);
  const header = rows[0] ?? [];
  if (HEADER.some((name, i) => header[i] !== name)) {
    throw new Error(`folha ${label}: cabeçalho inesperado`);
  }
  const result = new Map<string, Scores>();
  for (const row of rows.slice(1)) {
    if (row.length === 1 && row[0] === '') continue;
    const [id, , factualRaw, clarityRaw, actionRaw] = row;
    const where = `folha ${label}, item ${id}`;
    const factual = Number(factualRaw);
    if (factualRaw?.trim() === '' || (factual !== 0 && factual !== 1)) {
      throw new Error(`${where}: correcao_factual deve ser 0 ou 1`);
    }
    const clarity = parseLikert(clarityRaw, `${where}: clareza`);
    const actionability = parseLikert(actionRaw, `${where}: acionabilidade`);
    if (result.has(id)) {
      throw new Error(`${where}: id repetido`);
    }
    result.set(id, { factual: factual as 0 | 1, clarity, actionability });
  }
  return result;
}

function parseLikert(raw: string | undefined, where: string): number {
  const value = Number((raw ?? '').trim().replace(',', '.'));
  if ((raw ?? '').trim() === '' || !Number.isFinite(value) || value < 1 || value > 5) {
    throw new Error(`${where} deve estar entre 1 e 5`);
  }
  return value;
}

/** Reconstrói os pares (determinístico, refinado) na ordem dos ids da chave. */
export function importBlind(
  sheets: { A: string; B: string },
  key: BlindKey,
): { pairs: Array<{ det: Scores; llm: Scores }> } {
  const scoresA = parseScoreSheet(sheets.A, 'A');
  const scoresB = parseScoreSheet(sheets.B, 'B');
  const pairs: Array<{ det: Scores; llm: Scores }> = [];
  for (const id of Object.keys(key)) {
    const a = scoresA.get(id);
    const b = scoresB.get(id);
    if (!a || !b) {
      throw new Error(`item ${id} ausente em uma das folhas`);
    }
    pairs.push(key[id].A === 'deterministic' ? { det: a, llm: b } : { det: b, llm: a });
  }
  return { pairs };
}
