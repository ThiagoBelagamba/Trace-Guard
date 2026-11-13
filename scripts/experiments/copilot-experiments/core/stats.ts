/** Estatística usada pelo Experimento 5. Sem dependências externas. */

/** Intervalo de Wilson para uma proporção binomial. Para n = 0 devolve [0, 1]. */
export function wilson(
  successes: number,
  n: number,
  z = 1.96,
): { lower: number; upper: number } {
  if (n <= 0) {
    return { lower: 0, upper: 1 };
  }
  const p = successes / n;
  const z2 = z * z;
  const denom = 1 + z2 / n;
  const center = (p + z2 / (2 * n)) / denom;
  const half = (z * Math.sqrt((p * (1 - p)) / n + z2 / (4 * n * n))) / denom;
  return {
    lower: Math.max(0, center - half),
    upper: Math.min(1, center + half),
  };
}

/** Percentil pelo método do posto mais próximo: rank = ceil(p/100 * n). */
export function percentile(values: number[], p: number): number {
  if (values.length === 0) {
    throw new Error('percentile: lista vazia');
  }
  if (p < 0 || p > 100) {
    throw new Error(`percentile: p fora de [0, 100]: ${p}`);
  }
  const sorted = [...values].sort((x, y) => x - y);
  const rank = Math.max(1, Math.ceil((p * sorted.length) / 100));
  return sorted[rank - 1];
}

/** Kappa ponderado com pesos quadráticos. `categories` define a ordem e a escala. */
export function weightedKappa(a: number[], b: number[], categories: number[]): number {
  if (a.length !== b.length) {
    throw new Error('weightedKappa: avaliações com tamanhos diferentes');
  }
  const n = a.length;
  const k = categories.length;
  if (n === 0 || k < 2) {
    throw new Error('weightedKappa: dados insuficientes');
  }
  const index = new Map<number, number>();
  categories.forEach((c, i) => index.set(c, i));
  const obs = Array.from({ length: k }, () => new Array<number>(k).fill(0));
  const rowTotals = new Array<number>(k).fill(0);
  const colTotals = new Array<number>(k).fill(0);
  for (let t = 0; t < n; t++) {
    const i = index.get(a[t]);
    const j = index.get(b[t]);
    if (i === undefined || j === undefined) {
      throw new Error(`weightedKappa: valor fora das categorias: ${a[t]} / ${b[t]}`);
    }
    obs[i][j] += 1;
    rowTotals[i] += 1;
    colTotals[j] += 1;
  }
  let observed = 0;
  let expected = 0;
  for (let i = 0; i < k; i++) {
    for (let j = 0; j < k; j++) {
      const w = ((i - j) / (k - 1)) ** 2;
      observed += (w * obs[i][j]) / n;
      expected += (w * rowTotals[i] * colTotals[j]) / (n * n);
    }
  }
  if (expected === 0) {
    return observed === 0 ? 1 : 0;
  }
  return 1 - observed / expected;
}

/** Kappa de Cohen para categorias nominais. */
export function cohenKappa(a: (string | number)[], b: (string | number)[]): number {
  if (a.length !== b.length) {
    throw new Error('cohenKappa: avaliações com tamanhos diferentes');
  }
  const n = a.length;
  if (n === 0) {
    throw new Error('cohenKappa: dados insuficientes');
  }
  const countsA = new Map<string | number, number>();
  const countsB = new Map<string | number, number>();
  let agree = 0;
  for (let t = 0; t < n; t++) {
    if (a[t] === b[t]) agree += 1;
    countsA.set(a[t], (countsA.get(a[t]) ?? 0) + 1);
    countsB.set(b[t], (countsB.get(b[t]) ?? 0) + 1);
  }
  const po = agree / n;
  let pe = 0;
  for (const [cat, ca] of countsA) {
    pe += (ca / n) * ((countsB.get(cat) ?? 0) / n);
  }
  if (pe === 1) {
    return po === 1 ? 1 : 0;
  }
  return (po - pe) / (1 - pe);
}

/** Complemento da função de erro (Numerical Recipes, erro relativo < 1,2e-7). */
function erfc(x: number): number {
  const z = Math.abs(x);
  const t = 1 / (1 + 0.5 * z);
  const r =
    t *
    Math.exp(
      -z * z -
        1.26551223 +
        t *
          (1.00002368 +
            t *
              (0.37409196 +
                t *
                  (0.09678418 +
                    t *
                      (-0.18628806 +
                        t *
                          (0.27886807 +
                            t *
                              (-1.13520398 +
                                t * (1.48851587 + t * (-0.82215223 + t * 0.17087277)))))))),
    );
  return x >= 0 ? r : 2 - r;
}

/**
 * Teste de postos sinalizados de Wilcoxon (pareado). Zeros são descartados; |d| é ranqueado
 * com média nos empates; p bilateral por aproximação normal com correção de continuidade e
 * de empates; r = |z| / sqrt(n), com n = número de diferenças não nulas.
 * `w` é a menor das somas de postos (positivos ou negativos).
 */
export function wilcoxonSignedRank(diffs: number[]): { w: number; p: number; r: number } {
  const nonZero = diffs.filter((d) => d !== 0);
  const n = nonZero.length;
  if (n === 0) {
    return { w: 0, p: 1, r: 0 };
  }
  const order = nonZero
    .map((d, i) => ({ abs: Math.abs(d), positive: d > 0, i }))
    .sort((x, y) => x.abs - y.abs);
  const ranks = new Array<number>(n).fill(0);
  let tieCorrection = 0;
  let start = 0;
  while (start < n) {
    let end = start;
    while (end + 1 < n && order[end + 1].abs === order[start].abs) end++;
    const avgRank = (start + end) / 2 + 1;
    for (let k = start; k <= end; k++) ranks[k] = avgRank;
    const t = end - start + 1;
    tieCorrection += t * t * t - t;
    start = end + 1;
  }
  let wPlus = 0;
  let wMinus = 0;
  order.forEach((item, k) => {
    if (item.positive) wPlus += ranks[k];
    else wMinus += ranks[k];
  });
  const mean = (n * (n + 1)) / 4;
  const variance = (n * (n + 1) * (2 * n + 1)) / 24 - tieCorrection / 48;
  if (variance <= 0) {
    return { w: Math.min(wPlus, wMinus), p: 1, r: 0 };
  }
  const z = Math.max(0, Math.abs(wPlus - mean) - 0.5) / Math.sqrt(variance);
  const p = Math.min(1, erfc(z / Math.SQRT2));
  return { w: Math.min(wPlus, wMinus), p, r: z / Math.sqrt(n) };
}
