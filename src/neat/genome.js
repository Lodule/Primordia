import { clamp } from '../core/math.js';

/** Heterogeneous activation set (CPPN-style) — lets evolution discover oscillators, detectors and gates. */
export const ACTIVATIONS = ['tanh', 'tanh', 'sigmoid', 'relu', 'sin', 'gauss', 'abs', 'step'];
export const ACT_FN = {
  tanh: Math.tanh,
  sigmoid: (x) => 1 / (1 + Math.exp(-4.9 * x)),
  relu: (x) => (x > 0 ? x : 0),
  sin: Math.sin,
  gauss: (x) => Math.exp(-x * x),
  abs: Math.abs,
  step: (x) => (x > 0 ? 1 : 0),
  identity: (x) => x,
};

/** Non-neural, heritable phenotype traits with their legal bounds. */
export const TRAIT_BOUNDS = {
  size: [0.55, 2.4],
  diet: [0, 1],          // 0 = strict herbivore, 1 = strict carnivore
  senseRange: [60, 280],
  fov: [0.6, 3.6],       // radians
  mutationRate: [0.25, 3], // self-adaptive mutation (meta-evolution)
};

export class Genome {
  /**
   * @param {{id:number,type:'input'|'bias'|'output'|'hidden',act:string}[]} nodes
   * @param {{innov:number,from:number,to:number,w:number,enabled:boolean}[]} conns
   */
  constructor(nodes = [], conns = [], traits = {}) {
    this.nodes = nodes;
    this.conns = conns;
    this.traits = traits;
    this._nodeSet = null;
  }

  static create(nIn, nOut, rng, tracker, density = 0.15) {
    const nodes = [];
    for (let i = 0; i < nIn; i++) nodes.push({ id: i, type: 'input', act: 'identity' });
    nodes.push({ id: nIn, type: 'bias', act: 'identity' });
    for (let o = 0; o < nOut; o++) nodes.push({ id: nIn + 1 + o, type: 'output', act: 'tanh' });
    const conns = [];
    for (let i = 0; i <= nIn; i++) {
      for (let o = 0; o < nOut; o++) {
        if (rng() < density) {
          const from = i, to = nIn + 1 + o;
          conns.push({ innov: tracker.conn(from, to), from, to, w: rng.gauss() * 1.2, enabled: true });
        }
      }
    }
    conns.sort((a, b) => a.innov - b.innov);
    const traits = {
      size: clamp(1 + rng.gauss() * 0.15, ...TRAIT_BOUNDS.size),
      diet: clamp(Math.abs(rng.gauss()) * 0.22, 0, 1),
      senseRange: clamp(150 + rng.gauss() * 25, ...TRAIT_BOUNDS.senseRange),
      fov: clamp(2.0 + rng.gauss() * 0.3, ...TRAIT_BOUNDS.fov),
      mutationRate: 1,
    };
    return new Genome(nodes, conns, traits);
  }

  clone() {
    return new Genome(this.nodes.map((n) => ({ ...n })), this.conns.map((c) => ({ ...c })), { ...this.traits });
  }

  hasNode(id) {
    if (!this._nodeSet) this._nodeSet = new Set(this.nodes.map((n) => n.id));
    return this._nodeSet.has(id);
  }

  get hiddenCount() { return this.nodes.reduce((s, n) => s + (n.type === 'hidden'), 0); }
  get enabledCount() { return this.conns.reduce((s, c) => s + c.enabled, 0); }

  /** True if adding from->to would close a cycle (checked over ALL genes so toggling can never create one). */
  createsCycle(from, to) {
    if (from === to) return true;
    const out = new Map();
    for (const c of this.conns) {
      if (!out.has(c.from)) out.set(c.from, []);
      out.get(c.from).push(c.to);
    }
    const stack = [to], seen = new Set([to]);
    while (stack.length) {
      const n = stack.pop();
      if (n === from) return true;
      const next = out.get(n);
      if (next) for (const m of next) if (!seen.has(m)) { seen.add(m); stack.push(m); }
    }
    return false;
  }

  mutate(rng, tracker, rates, traitSigma = rates.traitSigma) {
    const mr = this.traits.mutationRate;
    // --- weights
    if (rng() < rates.weight) {
      for (const c of this.conns) {
        if (rng() < rates.weightPerConn * mr) {
          if (rng() < rates.weightReset) c.w = rng.gauss() * 1.5;
          else c.w += rng.gauss() * rates.weightSigma;
          c.w = clamp(c.w, -8, 8);
        }
      }
    }
    // --- structure
    if (rng() < rates.addConn * mr) this.mutateAddConn(rng, tracker);
    if (rng() < rates.addNode * mr) this.mutateAddNode(rng, tracker);
    if (rng() < rates.toggle * mr && this.conns.length) {
      const c = rng.pick(this.conns);
      c.enabled = !c.enabled;
    }
    if (rng() < rates.activation * mr) {
      const hidden = this.nodes.filter((n) => n.type === 'hidden');
      if (hidden.length) rng.pick(hidden).act = rng.pick(ACTIVATIONS);
    }
    // --- traits (Gaussian drift, mutation rate itself log-normal: self-adaptation)
    const t = this.traits, s = traitSigma * mr;
    t.size = clamp(t.size + rng.gauss() * s * 0.6, ...TRAIT_BOUNDS.size);
    t.diet = clamp(t.diet + rng.gauss() * s * 0.5, ...TRAIT_BOUNDS.diet);
    t.senseRange = clamp(t.senseRange + rng.gauss() * s * 60, ...TRAIT_BOUNDS.senseRange);
    t.fov = clamp(t.fov + rng.gauss() * s * 0.8, ...TRAIT_BOUNDS.fov);
    t.mutationRate = clamp(t.mutationRate * Math.exp(rng.gauss() * 0.12), ...TRAIT_BOUNDS.mutationRate);
    this._nodeSet = null;
    return this;
  }

  mutateAddConn(rng, tracker) {
    const sources = this.nodes.filter((n) => n.type !== 'output');
    const targets = this.nodes.filter((n) => n.type === 'hidden' || n.type === 'output');
    for (let attempt = 0; attempt < 24; attempt++) {
      const a = rng.pick(sources), b = rng.pick(targets);
      const existing = this.conns.find((c) => c.from === a.id && c.to === b.id);
      if (existing) {
        if (!existing.enabled) { existing.enabled = true; return true; }
        continue;
      }
      if (this.createsCycle(a.id, b.id)) continue;
      const innov = tracker.conn(a.id, b.id);
      this.insertConn({ innov, from: a.id, to: b.id, w: rng.gauss(), enabled: true });
      return true;
    }
    return false;
  }

  mutateAddNode(rng, tracker) {
    const enabled = this.conns.filter((c) => c.enabled);
    if (!enabled.length) return false;
    const c = rng.pick(enabled);
    c.enabled = false;
    const id = tracker.split(c.innov, this);
    this.nodes.push({ id, type: 'hidden', act: rng.pick(ACTIVATIONS) });
    this._nodeSet = null;
    this.insertConn({ innov: tracker.conn(c.from, id), from: c.from, to: id, w: 1, enabled: true });
    this.insertConn({ innov: tracker.conn(id, c.to), from: id, to: c.to, w: c.w, enabled: true });
    return true;
  }

  insertConn(gene) {
    // keep genes sorted by innovation for linear-time alignment
    let i = this.conns.length;
    while (i > 0 && this.conns[i - 1].innov > gene.innov) i--;
    if (this.conns[i - 1]?.innov === gene.innov) return; // duplicate marking — ignore
    this.conns.splice(i, 0, gene);
  }

  /**
   * NEAT crossover. `a` is the dominant parent: its topology is inherited
   * (matching genes are sampled from either parent), so the child is acyclic
   * whenever `a` is.
   */
  static crossover(a, b, rng) {
    const bMap = new Map(b.conns.map((c) => [c.innov, c]));
    const conns = a.conns.map((ca) => {
      const cb = bMap.get(ca.innov);
      if (!cb) return { ...ca };
      const src = rng() < 0.5 ? ca : cb;
      const enabled = !ca.enabled || !cb.enabled ? rng() > 0.75 : true;
      return { ...ca, w: src.w, enabled };
    });
    const nodes = a.nodes.map((n) => ({ ...n }));
    const traits = {};
    for (const k of Object.keys(a.traits)) {
      const r = rng();
      traits[k] = r < 0.4 ? a.traits[k] : r < 0.8 ? b.traits[k] : (a.traits[k] + b.traits[k]) / 2;
    }
    return new Genome(nodes, conns, traits);
  }

  /** Compatibility distance δ = c1·E/N + c2·D/N + c3·W̄ + trait term. */
  static distance(a, b, k) {
    const A = a.conns, B = b.conns;
    let i = 0, j = 0, matching = 0, wDiff = 0, disjoint = 0;
    while (i < A.length && j < B.length) {
      const ia = A[i].innov, ib = B[j].innov;
      if (ia === ib) { matching++; wDiff += Math.abs(A[i].w - B[j].w); i++; j++; }
      else if (ia < ib) { disjoint++; i++; }
      else { disjoint++; j++; }
    }
    const excess = (A.length - i) + (B.length - j);
    const N = Math.max(A.length, B.length, 1) < 20 ? 1 : Math.max(A.length, B.length);
    const ta = a.traits, tb = b.traits;
    const traitD = Math.abs(ta.diet - tb.diet) * 2 + Math.abs(ta.size - tb.size) + Math.abs(ta.senseRange - tb.senseRange) / 200;
    return (k.c1 * excess) / N + (k.c2 * disjoint) / N + k.c3 * (matching ? wDiff / matching : 0) + k.traits * traitD;
  }

  toJSON() { return { nodes: this.nodes, conns: this.conns, traits: this.traits }; }
  static fromJSON(o) {
    return new Genome(o.nodes.map((n) => ({ ...n })), o.conns.map((c) => ({ ...c })), { ...o.traits });
  }
}
