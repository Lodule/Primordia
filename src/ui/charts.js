/** Lightweight canvas charts: multi-series sparklines and a Muller (relative-abundance) plot. */

function prep(canvas) {
  const dpr = window.devicePixelRatio || 1;
  const r = canvas.getBoundingClientRect();
  const w = Math.max(1, Math.round(r.width * dpr)), h = Math.max(1, Math.round(r.height * dpr));
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, r.width, r.height);
  return { ctx, W: r.width, H: r.height };
}

export const CHARTS = [
  { title: 'Population & resources', series: [
    { key: 'population', label: 'organisms', color: '#5ef0c4' },
    { key: 'plants', label: 'plants', color: '#2f7d50', scale: 'own' },
  ] },
  { title: 'Trophic structure', series: [
    { key: 'herbivores', label: 'herbivores', color: '#7dffa8' },
    { key: 'carnivores', label: 'carnivores', color: '#ff5d73' },
  ] },
  { title: 'Living species', series: [{ key: 'species', label: 'species', color: '#8a7dff' }] },
  { title: 'Brain complexity (mean)', series: [
    { key: 'meanConns', label: 'synapses', color: '#49d6ff' },
    { key: 'meanHidden', label: 'hidden neurons', color: '#ffb547', scale: 'own' },
  ] },
  { title: 'Mean diet (0 = plant, 1 = meat)', series: [{ key: 'meanDiet', label: 'diet', color: '#ff8a5b', fixed: [0, 1] }] },
  { title: 'Body size & sensing', series: [
    { key: 'meanSize', label: 'size', color: '#d8dee9' },
    { key: 'meanSense', label: 'sense range', color: '#49d6ff', scale: 'own' },
  ] },
  { title: 'Self-adapted mutation rate', series: [{ key: 'meanMutRate', label: 'μ', color: '#ff4fa3' }] },
  { title: 'Signal variance (communication)', series: [{ key: 'signalVar', label: 'var', color: '#ffb547' }] },
];

export class ChartPanel {
  constructor(container) {
    this.items = CHARTS.map((def) => {
      const el = document.createElement('div');
      el.className = 'chart';
      el.innerHTML = `<header><span>${def.title}</span><b></b></header><canvas></canvas>`;
      container.appendChild(el);
      return { def, canvas: el.querySelector('canvas'), value: el.querySelector('b') };
    });
  }

  draw(samples) {
    if (!samples.length) return;
    for (const { def, canvas, value } of this.items) {
      const { ctx, W, H } = prep(canvas);
      let sharedMax = -Infinity, sharedMin = Infinity;
      for (const s of def.series) if (s.scale !== 'own' && !s.fixed) for (const row of samples) {
        sharedMax = Math.max(sharedMax, row[s.key]); sharedMin = Math.min(sharedMin, row[s.key]);
      }
      const labels = [];
      for (const s of def.series) {
        let lo, hi;
        if (s.fixed) [lo, hi] = s.fixed;
        else if (s.scale === 'own') {
          lo = Infinity; hi = -Infinity;
          for (const row of samples) { lo = Math.min(lo, row[s.key]); hi = Math.max(hi, row[s.key]); }
        } else { lo = sharedMin; hi = sharedMax; }
        lo = Math.min(lo, 0);
        if (hi - lo < 1e-9) hi = lo + 1;
        ctx.strokeStyle = s.color; ctx.lineWidth = 1.5;
        ctx.beginPath();
        samples.forEach((row, i) => {
          const x = (i / Math.max(1, samples.length - 1)) * W;
          const y = H - 3 - ((row[s.key] - lo) / (hi - lo)) * (H - 8);
          i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
        });
        ctx.stroke();
        const v = samples[samples.length - 1][s.key];
        labels.push(`<span style="color:${s.color}">${s.label} ${Number.isInteger(v) ? v : v.toFixed(2)}</span>`);
      }
      value.innerHTML = labels.join(' · ');
    }
  }
}

/** Order species by depth-first traversal of the phylogeny so related lineages sit together. */
export function phyloOrder(species) {
  const children = new Map();
  const roots = [];
  for (const s of species.list) {
    if (s.parentId === null) roots.push(s);
    else { if (!children.has(s.parentId)) children.set(s.parentId, []); children.get(s.parentId).push(s); }
  }
  const order = [];
  const stack = roots.slice().reverse();
  while (stack.length) {
    const s = stack.pop();
    order.push(s);
    const ch = children.get(s.id);
    if (ch) for (let i = ch.length - 1; i >= 0; i--) stack.push(ch[i]);
  }
  return order;
}

export function drawMuller(canvas, world) {
  const { ctx, W, H } = prep(canvas);
  const ab = world.stats.abundance;
  if (ab.length < 2) return;
  const order = phyloOrder(world.species);
  const totals = ab.map((a) => { let t = 0; for (const k in a.counts) t += a.counts[k]; return t || 1; });
  const base = new Float64Array(ab.length);
  const top = 22, h = H - top - 4;
  const xOf = (i) => (i / (ab.length - 1)) * W;
  for (const sp of order) {
    let present = false;
    for (const a of ab) if (a.counts[sp.id]) { present = true; break; }
    if (!present) continue;
    ctx.fillStyle = `hsl(${sp.hue},65%,52%)`;
    ctx.beginPath();
    for (let i = 0; i < ab.length; i++) ctx.lineTo(xOf(i), top + base[i] * h);
    const upper = [];
    for (let i = 0; i < ab.length; i++) { base[i] += (ab[i].counts[sp.id] || 0) / totals[i]; upper.push(base[i]); }
    for (let i = ab.length - 1; i >= 0; i--) ctx.lineTo(xOf(i), top + upper[i] * h);
    ctx.closePath();
    ctx.fill();
  }
}
