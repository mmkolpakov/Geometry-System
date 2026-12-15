/**
 * Deterministic PRNG and index-hashing utilities shared across domain & 3D layers.
 */

/** Fast Mulberry32 deterministic PRNG in [0, 1). */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Deterministic Knuth multiplicative index hash in [0, 1). */
export function hashIndex(index: number, salt = 0): number {
  const mixed = ((index + 1) * 2654435761) ^ Math.imul(salt | 0, 2246822519);
  return (mixed >>> 0) / 4294967296;
}

/** Deterministic integer xorshift hash returning [normalized in [-1, 1], nextSeed]. */
export function xorshiftNoise(seed: number): [number, number] {
  const x = (seed ^ (seed >>> 13)) * 1274126177;
  const next = x >>> 0;
  return [((x ^ (x >>> 16)) >>> 0) / 2147483648 - 1, next];
}
