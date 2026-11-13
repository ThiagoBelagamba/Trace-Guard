import { describe, it, expect } from 'vitest';
import { createRng, pick, intBetween } from './rng';

function take(rng: () => number, n: number): number[] {
  return Array.from({ length: n }, () => rng());
}

describe('createRng', () => {
  it('gera a mesma sequência para a mesma semente', () => {
    expect(take(createRng('a'), 20)).toEqual(take(createRng('a'), 20));
  });

  it('gera sequência diferente para outra semente', () => {
    expect(take(createRng('a'), 20)).not.toEqual(take(createRng('b'), 20));
  });

  it('devolve valores em [0, 1)', () => {
    for (const v of take(createRng('limites'), 1000)) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });
});

describe('pick', () => {
  it('escolhe um item da lista de forma determinística', () => {
    const items = ['x', 'y', 'z', 'w'];
    expect(pick(createRng('p'), items)).toBe(pick(createRng('p'), items));
    expect(items).toContain(pick(createRng('p'), items));
  });

  it('falha com lista vazia', () => {
    expect(() => pick(createRng('p'), [])).toThrow('lista vazia');
  });
});

describe('intBetween', () => {
  it('cobre os dois extremos e nunca sai do intervalo', () => {
    const rng = createRng('faixa');
    const seen = new Set<number>();
    for (let i = 0; i < 500; i++) {
      const v = intBetween(rng, 3, 6);
      expect(v).toBeGreaterThanOrEqual(3);
      expect(v).toBeLessThanOrEqual(6);
      seen.add(v);
    }
    expect([...seen].sort()).toEqual([3, 4, 5, 6]);
  });

  it('aceita intervalo de um só valor e rejeita intervalo invertido', () => {
    expect(intBetween(createRng('u'), 7, 7)).toBe(7);
    expect(() => intBetween(createRng('u'), 5, 4)).toThrow('intervalo inválido');
  });
});
