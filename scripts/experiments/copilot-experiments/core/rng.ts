/** Gerador pseudoaleatório determinístico: mulberry32 sobre hash FNV-1a da semente. */

function fnv1a(text: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

export function createRng(seed: string): () => number {
  let state = fnv1a(seed);
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function pick<T>(rng: () => number, items: T[]): T {
  if (items.length === 0) {
    throw new Error('pick: lista vazia');
  }
  return items[Math.floor(rng() * items.length)];
}

/** Inteiro uniforme em [min, max], extremos incluídos. */
export function intBetween(rng: () => number, min: number, max: number): number {
  if (!Number.isInteger(min) || !Number.isInteger(max) || max < min) {
    throw new Error(`intBetween: intervalo inválido [${min}, ${max}]`);
  }
  return min + Math.floor(rng() * (max - min + 1));
}
