/**
 * Seeded, serialisable PRNG (mulberry32). Every stochastic decision in the
 * simulation flows through one instance, which makes whole evolutionary
 * histories bit-for-bit reproducible from a single integer seed.
 */
export function createRng(seed = 1) {
  let s = seed >>> 0;
  let spare = null;
  const rng = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  rng.range = (a, b) => a + (b - a) * rng();
  rng.int = (n) => Math.floor(rng() * n);
  rng.chance = (p) => rng() < p;
  rng.pick = (arr) => arr[Math.floor(rng() * arr.length)];
  rng.gauss = () => {
    if (spare !== null) { const v = spare; spare = null; return v; }
    let u, v, r;
    do { u = rng() * 2 - 1; v = rng() * 2 - 1; r = u * u + v * v; } while (r === 0 || r >= 1);
    const m = Math.sqrt((-2 * Math.log(r)) / r);
    spare = v * m;
    return u * m;
  };
  rng.getState = () => ({ s, spare });
  rng.setState = (st) => { s = st.s >>> 0; spare = st.spare ?? null; };
  return rng;
}
