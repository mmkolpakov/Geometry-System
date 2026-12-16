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

/** Deterministic 32-bit integer xorshift hash returning [normalized in [-1, 1], nextSeed]. */
export function xorshiftNoise(seed: number): [number, number] {
  let s = (seed | 0) || 0x6d2b79f5;
  s ^= s << 13;
  s ^= s >>> 17;
  s ^= s << 5;
  s = Math.imul(s, 1597334677) || 0x9e3779b9;
  const next = s >>> 0;
  return [next / 2147483648 - 1, next];
}
