/**
 * Seeded randomness for map generation. Every map is generated from a text seed, so the same seed and
 * settings give the same map. Client-safe and dependency-free.
 */

/** cyrb128: hashes a string into four 32-bit integers. */
function hash128(text: string): [number, number, number, number] {
  let h1 = 1779033703;
  let h2 = 3144134277;
  let h3 = 1013904242;
  let h4 = 2773480762;
  for (let index = 0; index < text.length; index++) {
    const code = text.charCodeAt(index);
    h1 = h2 ^ Math.imul(h1 ^ code, 597399067);
    h2 = h3 ^ Math.imul(h2 ^ code, 2869860233);
    h3 = h4 ^ Math.imul(h3 ^ code, 951274213);
    h4 = h1 ^ Math.imul(h4 ^ code, 2716044179);
  }
  h1 = Math.imul(h3 ^ (h1 >>> 18), 597399067);
  h2 = Math.imul(h4 ^ (h2 >>> 22), 2869860233);
  h3 = Math.imul(h1 ^ (h3 >>> 17), 951274213);
  h4 = Math.imul(h2 ^ (h4 >>> 19), 2716044179);
  h1 ^= h2 ^ h3 ^ h4;
  h2 ^= h1;
  h3 ^= h1;
  h4 ^= h1;
  return [h1 >>> 0, h2 >>> 0, h3 >>> 0, h4 >>> 0];
}

/** sfc32: a small, fast generator with 128 bits of state. Returns floats in [0, 1). */
function sfc32(a: number, b: number, c: number, d: number): () => number {
  return () => {
    a |= 0;
    b |= 0;
    c |= 0;
    d |= 0;
    const t = (((a + b) | 0) + d) | 0;
    d = (d + 1) | 0;
    a = b ^ (b >>> 9);
    b = (c + (c << 3)) | 0;
    c = (c << 21) | (c >>> 11);
    c = (c + t) | 0;
    return (t >>> 0) / 4294967296;
  };
}

/** A generator for one purpose (`salt`) of a seed, independent of the seed's other streams. */
export function createRandom(seed: string, salt = ""): () => number {
  const next = sfc32(...hash128(`${seed}\u0000${salt}`));
  for (let index = 0; index < 12; index++) next(); // let the state mix
  return next;
}

/** A 32-bit integer derived from a seed, for hashing positions. */
export function seedNumber(seed: string, salt = ""): number {
  return hash128(`${seed}\u0000${salt}`)[0];
}

/** Stable pseudo-random value in [0, 1) for an integer position, so per-cell detail never flickers. */
export function hash2(x: number, y: number, seed = 0): number {
  let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(seed | 0, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

// No 0/o or 1/l, so a seed read aloud or copied by hand stays unambiguous.
const SEED_ALPHABET = "abcdefghijkmnpqrstuvwxyz23456789";

/** A short random seed like "k7mqx2". Works without a secure context. */
export function randomSeed(length = 6): string {
  const values = new Uint32Array(length);
  globalThis.crypto.getRandomValues(values);
  return Array.from(values, (value) => SEED_ALPHABET[value % SEED_ALPHABET.length]).join("");
}
