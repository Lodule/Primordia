import { ACT_FN } from './genome.js';

/**
 * Phenotype: a genome compiled into a flat, topologically-ordered evaluation
 * program (Kahn's algorithm). Activation is a single pass over typed arrays.
 */
export class Network {
  constructor(genome) {
    const nodes = genome.nodes;
    const index = new Map();
    nodes.forEach((n, i) => index.set(n.id, i));
    this.size = nodes.length;
    this.values = new Float64Array(this.size);
    this.inputIdx = [];
    this.outputIdx = [];
    this.biasIdx = -1;
    nodes.forEach((n, i) => {
      if (n.type === 'input') this.inputIdx.push(i);
      else if (n.type === 'output') this.outputIdx.push(i);
      else if (n.type === 'bias') this.biasIdx = i;
    });

    const incoming = Array.from({ length: this.size }, () => []);
    const outgoing = Array.from({ length: this.size }, () => []);
    const indeg = new Int32Array(this.size);
    for (const c of genome.conns) {
      if (!c.enabled) continue;
      const f = index.get(c.from), t = index.get(c.to);
      if (f === undefined || t === undefined) continue;
      incoming[t].push([f, c.w]);
      outgoing[f].push(t);
      indeg[t]++;
    }
    const queue = [];
    for (let i = 0; i < this.size; i++) if (indeg[i] === 0) queue.push(i);
    const order = [];
    while (queue.length) {
      const n = queue.shift();
      order.push(n);
      for (const m of outgoing[n]) if (--indeg[m] === 0) queue.push(m);
    }
    const compute = order.filter((i) => nodes[i].type === 'hidden' || nodes[i].type === 'output');
    this.order = Int32Array.from(compute);
    this.fns = compute.map((i) => ACT_FN[nodes[i].act] || Math.tanh);
    const starts = [0], src = [], ws = [];
    for (const i of compute) {
      for (const [f, w] of incoming[i]) { src.push(f); ws.push(w); }
      starts.push(src.length);
    }
    this.starts = Int32Array.from(starts);
    this.src = Int32Array.from(src);
    this.w = Float64Array.from(ws);
    this.outputs = new Float64Array(this.outputIdx.length);
  }

  activate(inputs) {
    const v = this.values;
    for (let i = 0; i < this.inputIdx.length; i++) v[this.inputIdx[i]] = inputs[i];
    if (this.biasIdx >= 0) v[this.biasIdx] = 1;
    const { order, starts, src, w, fns } = this;
    for (let k = 0; k < order.length; k++) {
      let sum = 0;
      for (let e = starts[k]; e < starts[k + 1]; e++) sum += v[src[e]] * w[e];
      v[order[k]] = fns[k](sum);
    }
    for (let o = 0; o < this.outputIdx.length; o++) this.outputs[o] = v[this.outputIdx[o]];
    return this.outputs;
  }
}
