import { describe, it, expect } from 'vitest';
import { wilson, percentile, weightedKappa, cohenKappa, wilcoxonSignedRank } from './stats';

describe('wilson', () => {
  it('13/13 tem limite inferior ≈ 0,772', () => {
    const { lower, upper } = wilson(13, 13);
    expect(Math.abs(lower - 0.772)).toBeLessThanOrEqual(0.001);
    expect(upper).toBeCloseTo(1, 10);
  });

  it('112/112 tem limite inferior ≈ 0,967', () => {
    expect(Math.abs(wilson(112, 112).lower - 0.967)).toBeLessThanOrEqual(0.001);
  });

  it('0/10 tem limite inferior 0', () => {
    expect(wilson(0, 10).lower).toBe(0);
  });

  it('n = 0 devolve o intervalo todo', () => {
    expect(wilson(0, 0)).toEqual({ lower: 0, upper: 1 });
  });
});

describe('percentile', () => {
  const hundred = Array.from({ length: 100 }, (_, i) => i + 1);

  it('p95 de 1..100 é 95 (posto mais próximo)', () => {
    expect(percentile(hundred, 95)).toBe(95);
  });

  it('ordena os valores e trata os extremos', () => {
    expect(percentile([5, 1, 3], 50)).toBe(3);
    expect(percentile([5, 1, 3], 0)).toBe(1);
    expect(percentile([5, 1, 3], 100)).toBe(5);
  });

  it('falha com lista vazia', () => {
    expect(() => percentile([], 50)).toThrow('lista vazia');
  });
});

describe('kappa', () => {
  const scale = [1, 2, 3, 4, 5];

  it('weightedKappa de avaliações idênticas é 1', () => {
    const x = [1, 2, 3, 4, 5, 3, 2];
    expect(weightedKappa(x, x, scale)).toBeCloseTo(1, 10);
  });

  it('weightedKappa de avaliações opostas é negativo', () => {
    expect(weightedKappa([1, 5], [5, 1], scale)).toBeLessThan(0);
  });

  it('cohenKappa([1,1,0,0],[1,0,0,0]) = 0,5', () => {
    expect(cohenKappa([1, 1, 0, 0], [1, 0, 0, 0])).toBeCloseTo(0.5, 10);
  });
});

describe('wilcoxonSignedRank', () => {
  it('30 diferenças +1 dão p < 0,001', () => {
    const result = wilcoxonSignedRank(Array.from({ length: 30 }, () => 1));
    expect(result.p).toBeLessThan(0.001);
    expect(result.w).toBe(0);
    expect(result.r).toBeGreaterThan(0.8);
  });

  it('diferenças simétricas dão p > 0,9', () => {
    const diffs = [1, -1, 2, -2, 3, -3, 1, -1, 2, -2, 3, -3];
    expect(wilcoxonSignedRank(diffs).p).toBeGreaterThan(0.9);
  });

  it('descarta zeros', () => {
    expect(wilcoxonSignedRank([0, 0, 0])).toEqual({ w: 0, p: 1, r: 0 });
    const withZeros = wilcoxonSignedRank([0, 1, 1, 1, 1, 1, 1, 1, 1, 0]);
    const without = wilcoxonSignedRank([1, 1, 1, 1, 1, 1, 1, 1]);
    expect(withZeros).toEqual(without);
  });
});
