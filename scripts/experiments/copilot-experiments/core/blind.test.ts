import { describe, it, expect } from 'vitest';
import { exportBlind, importBlind, parseCsv, toCsv, type Scores } from './blind';

const items = Array.from({ length: 30 }, (_, i) => ({
  id: `L-${String(i + 1).padStart(2, '0')}`,
  deterministic: `Texto base ${i + 1}, com "aspas" e vírgula.\nSegunda linha.`,
  llm: `Texto refinado ${i + 1}`,
}));

const DET: Scores = { factual: 1, clarity: 4, actionability: 3 };
const LLM: Scores = { factual: 0, clarity: 2, actionability: 5 };

/** Preenche uma folha como um avaliador faria, dando notas conforme a origem real do texto. */
function fill(sheet: string, label: 'A' | 'B', key: ReturnType<typeof exportBlind>['key']): string {
  const rows = parseCsv(sheet);
  const filled = rows.map((row, i) => {
    if (i === 0) return row;
    const scores = key[row[0]][label] === 'deterministic' ? DET : LLM;
    return [row[0], row[1], String(scores.factual), String(scores.clarity), String(scores.actionability)];
  });
  return toCsv(filled);
}

describe('exportBlind', () => {
  it('a mesma semente gera a mesma chave e as mesmas folhas', () => {
    const one = exportBlind(items, 'semente-1');
    const two = exportBlind(items, 'semente-1');
    expect(two.key).toEqual(one.key);
    expect(two.sheetA).toBe(one.sheetA);
    expect(two.sheetB).toBe(one.sheetB);
  });

  it('sementes diferentes geram chaves diferentes', () => {
    expect(exportBlind(items, 'semente-1').key).not.toEqual(exportBlind(items, 'semente-2').key);
  });

  it('sorteia as duas ordens e mantém A e B opostos', () => {
    const { key } = exportBlind(items, 'semente-1');
    const entries = Object.values(key);
    expect(entries.some((e) => e.A === 'deterministic')).toBe(true);
    expect(entries.some((e) => e.A === 'llm')).toBe(true);
    for (const e of entries) expect(e.A).not.toBe(e.B);
  });

  it('nenhuma folha contém a palavra "LLM" nem "determinístico"', () => {
    const { sheetA, sheetB } = exportBlind(items, 'semente-1');
    for (const sheet of [sheetA, sheetB]) {
      expect(sheet).not.toMatch(/llm/i);
      expect(sheet).not.toMatch(/determin/i);
    }
  });

  it('as colunas de nota saem vazias e o CSV escapa aspas, vírgulas e quebras de linha', () => {
    const tricky = [
      { id: 'L-01', deterministic: 'a, "b"\nc', llm: 'd, "e"\nf' },
    ];
    const { sheetA, key } = exportBlind(tricky, 's');
    const rows = parseCsv(sheetA);
    expect(rows[0]).toEqual(['id', 'texto', 'correcao_factual', 'clareza', 'acionabilidade']);
    expect(rows).toHaveLength(2);
    expect(rows[1].slice(2)).toEqual(['', '', '']);
    const original = key['L-01'].A === 'deterministic' ? tricky[0].deterministic : tricky[0].llm;
    expect(rows[1][1]).toBe(original);
    expect(sheetA).toMatch(/""[be]""/);
  });

  it('rejeita ids repetidos', () => {
    expect(() => exportBlind([items[0], items[0]], 's')).toThrow('id duplicado');
  });
});

describe('importBlind', () => {
  it('importBlind(exportBlind(x)) reconstrói os pares na ordem original', () => {
    const { sheetA, sheetB, key } = exportBlind(items, 'semente-1');
    const { pairs } = importBlind({ A: fill(sheetA, 'A', key), B: fill(sheetB, 'B', key) }, key);
    expect(pairs).toHaveLength(items.length);
    for (const pair of pairs) {
      expect(pair.det).toEqual(DET);
      expect(pair.llm).toEqual(LLM);
    }
    expect(Object.keys(key)).toEqual(items.map((i) => i.id));
  });

  it('segue a ordem dos ids da chave mesmo com linhas embaralhadas na folha', () => {
    const { sheetA, sheetB, key } = exportBlind(items.slice(0, 3), 'semente-1');
    const reversed = (sheet: string, label: 'A' | 'B') => {
      const [head, ...body] = parseCsv(fill(sheet, label, key));
      return toCsv([head, ...body.reverse()]);
    };
    const { pairs } = importBlind({ A: reversed(sheetA, 'A'), B: reversed(sheetB, 'B') }, key);
    expect(pairs).toHaveLength(3);
    expect(pairs.every((p) => p.det.clarity === 4 && p.llm.clarity === 2)).toBe(true);
  });

  it('falha quando há nota faltando ou fora da escala', () => {
    const { sheetA, sheetB, key } = exportBlind(items.slice(0, 2), 'semente-1');
    expect(() => importBlind({ A: sheetA, B: sheetB }, key)).toThrow('correcao_factual');
    const filledA = parseCsv(fill(sheetA, 'A', key));
    filledA[1][3] = '9';
    expect(() => importBlind({ A: toCsv(filledA), B: fill(sheetB, 'B', key) }, key)).toThrow('clareza');
  });
});
