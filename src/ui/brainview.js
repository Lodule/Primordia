import { INPUT_LABELS, OUTPUT_LABELS } from '../sim/creature.js';

const ACT_GLYPH = { tanh: 'ʃ', sigmoid: 'σ', relu: '⌐', sin: '∿', gauss: '∩', abs: 'V', step: '⊓', identity: '' };

/** Live visualisation of an evolved NEAT network, laid out by longest-path depth. */
export class BrainView {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.layoutFor = null;
  }

  layout(creature) {
    const g = creature.genome;
    const nodes = g.nodes;
    const idx = new Map(nodes.map((n, i) => [n.id, i]));
    const depth = new Map();
    for (const n of nodes) depth.set(n.id, n.type === 'input' || n.type === 'bias' ? 0 : 1);
    const enabled = g.conns.filter((c) => c.enabled);
    // longest-path relaxation (graph is a DAG)
    for (let iter = 0; iter < nodes.length; iter++) {
      let changed = false;
      for (const c of enabled) {
        const d = depth.get(c.from) + 1;
        if (d > depth.get(c.to)) { depth.set(c.to, d); changed = true; }
      }
      if (!changed) break;
    }
    let maxD = 1;
    for (const n of nodes) if (n.type === 'hidden') maxD = Math.max(maxD, depth.get(n.id));
    for (const n of nodes) if (n.type === 'output') depth.set(n.id, maxD + 1);
    const cols = new Map();
    for (const n of nodes) {
      const d = depth.get(n.id);
      if (!cols.has(d)) cols.set(d, []);
      cols.get(d).push(n);
    }
    this.pos = new Map();
    this.cols = maxD + 1;
    for (const [d, list] of cols) {
      list.forEach((n, i) => this.pos.set(n.id, { d, i, n: list.length }));
    }
    this.nodes = nodes;
    this.idx = idx;
    this.enabled = enabled;
    this.layoutFor = creature;
    this.genomeRef = g;
  }

  draw(creature) {
    if (!creature) return;
    if (this.layoutFor !== creature || this.genomeRef !== creature.genome) this.layout(creature);
    const cv = this.canvas, dpr = window.devicePixelRatio || 1;
    const r = cv.getBoundingClientRect();
    if (cv.width !== Math.round(r.width * dpr)) { cv.width = Math.round(r.width * dpr); cv.height = Math.round(r.height * dpr); }
    const ctx = this.ctx, W = r.width, H = r.height;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    const left = 78, right = 104, top = 14, bottom = 10;
    const xOf = (d) => left + (d / this.cols) * (W - left - right);
    const P = new Map();
    for (const [id, p] of this.pos) {
      const n = this.nodes[this.idx.get(id)];
      const span = H - top - bottom;
      let y;
      if (n.type === 'input' || n.type === 'bias' || n.type === 'output') y = top + ((p.i + 0.5) / p.n) * span;
      else y = top + ((p.i + 1) / (p.n + 1)) * span;
      P.set(id, { x: xOf(p.d), y });
    }
    const vals = creature.brain.values;
    // edges
    for (const c of this.enabled) {
      const a = P.get(c.from), b = P.get(c.to);
      if (!a || !b) continue;
      const signal = Math.abs(vals[this.idx.get(c.from)] * c.w);
      const alpha = Math.min(0.9, 0.12 + signal * 0.35);
      ctx.strokeStyle = c.w > 0 ? `rgba(73,214,255,${alpha})` : `rgba(255,79,163,${alpha})`;
      ctx.lineWidth = Math.min(4, 0.5 + Math.abs(c.w) * 0.6);
      ctx.beginPath();
      const mx = (a.x + b.x) / 2;
      ctx.moveTo(a.x, a.y);
      ctx.bezierCurveTo(mx, a.y, mx, b.y, b.x, b.y);
      ctx.stroke();
    }
    // nodes
    ctx.font = '10px "JetBrains Mono", monospace';
    ctx.textBaseline = 'middle';
    let ii = 0, oi = 0;
    for (const n of this.nodes) {
      const p = P.get(n.id);
      const v = vals[this.idx.get(n.id)] || 0;
      const rad = n.type === 'hidden' ? 6 : 4.5;
      const k = Math.max(-1, Math.min(1, v));
      ctx.fillStyle = k >= 0 ? `rgba(94,240,196,${0.25 + k * 0.75})` : `rgba(255,79,163,${0.25 - k * 0.75})`;
      ctx.strokeStyle = '#2a3547';
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(p.x, p.y, rad, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      if (n.type === 'input') {
        ctx.fillStyle = '#7b8698'; ctx.textAlign = 'right';
        ctx.fillText(INPUT_LABELS[ii++] || '', p.x - 8, p.y);
      } else if (n.type === 'bias') {
        ctx.fillStyle = '#7b8698'; ctx.textAlign = 'right';
        ctx.fillText('bias', p.x - 8, p.y);
      } else if (n.type === 'output') {
        ctx.fillStyle = '#d8dee9'; ctx.textAlign = 'left';
        ctx.fillText(`${OUTPUT_LABELS[oi++]} ${v >= 0 ? ' ' : ''}${v.toFixed(2)}`, p.x + 8, p.y);
      } else {
        ctx.fillStyle = '#05070a'; ctx.textAlign = 'center';
        ctx.fillText(ACT_GLYPH[n.act] || '', p.x, p.y + 0.5);
      }
    }
  }
}
