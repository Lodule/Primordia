/**
 * Phylogenetic tree ("tree of life") renderer. Species with negligible
 * success are pruned and their descendants re-attached to the nearest
 * visible ancestor, keeping the tree readable over very long runs.
 */
export class PhyloView {
  constructor(canvas, tip) {
    this.canvas = canvas;
    this.tip = tip;
    this.rows = [];
    canvas.addEventListener('mousemove', (e) => this.hover(e));
    canvas.addEventListener('mouseleave', () => { this.tip.hidden = true; });
    canvas.addEventListener('click', (e) => { const r = this.hit(e); if (r && this.onPick) this.onPick(r.sp); });
  }

  build(world) {
    const all = world.species.list;
    const visible = (s) => s.extinct === null || s.peak >= 6;
    const visAncestor = (s) => {
      let p = s.parentId;
      while (p !== null && !visible(all[p])) p = all[p].parentId;
      return p;
    };
    const kids = new Map(), roots = [];
    for (const s of all) {
      if (!visible(s)) continue;
      const a = visAncestor(s);
      if (a === null) roots.push(s);
      else { if (!kids.has(a)) kids.set(a, []); kids.get(a).push(s); }
    }
    const rows = [];
    const walk = (s, parentRow) => {
      const row = { sp: s, parentRow, y: rows.length };
      rows.push(row);
      for (const c of kids.get(s.id) || []) walk(c, row);
    };
    for (const r of roots) walk(r, null);
    this.rows = rows;
    return rows;
  }

  draw(world) {
    const rows = this.build(world);
    const cv = this.canvas, dpr = window.devicePixelRatio || 1;
    const rowH = 9;
    const W = cv.parentElement.clientWidth;
    const H = Math.max(200, rows.length * rowH + 20);
    cv.style.height = H + 'px';
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    const ctx = cv.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    const T = Math.max(1, world.tick);
    const L = 8, R = W - 8;
    this.xOf = (t) => L + (t / T) * (R - L);
    this.rowH = rowH;
    // time grid
    ctx.strokeStyle = '#141b26'; ctx.lineWidth = 1;
    ctx.fillStyle = '#4a5568'; ctx.font = '9px "JetBrains Mono", monospace';
    for (let k = 1; k < 5; k++) {
      const x = L + (k / 5) * (R - L);
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke();
    }
    for (const row of rows) {
      const s = row.sp;
      const y = 10 + row.y * rowH;
      row.py = y;
      const x0 = this.xOf(s.born), x1 = this.xOf(s.extinct ?? world.tick);
      if (row.parentRow) {
        ctx.strokeStyle = 'rgba(123,134,152,.35)'; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(x0, 10 + row.parentRow.y * rowH); ctx.lineTo(x0, y); ctx.stroke();
      }
      const alive = s.extinct === null;
      ctx.strokeStyle = alive ? `hsl(${s.hue},80%,60%)` : `hsla(${s.hue},40%,45%,.75)`;
      ctx.lineWidth = Math.min(6, 1 + Math.log2(1 + s.peak) * 0.7);
      ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(Math.max(x1, x0 + 1.5), y); ctx.stroke();
      if (alive) {
        ctx.fillStyle = `hsl(${s.hue},80%,65%)`;
        ctx.beginPath(); ctx.arc(x1, y, 2.5, 0, Math.PI * 2); ctx.fill();
      }
      if (this.highlight === s.id) {
        ctx.strokeStyle = '#fff'; ctx.lineWidth = 1;
        ctx.strokeRect(x0 - 2, y - 4, x1 - x0 + 4, 8);
      }
    }
  }

  hit(e) {
    const r = this.canvas.getBoundingClientRect();
    const y = e.clientY - r.top, x = e.clientX - r.left;
    let best = null, bd = 6;
    for (const row of this.rows) {
      const d = Math.abs(row.py - y);
      if (d < bd) { const s = row.sp; if (x >= this.xOf(s.born) - 6) { bd = d; best = row; } }
    }
    return best;
  }

  hover(e) {
    const row = this.hit(e);
    if (!row) { this.tip.hidden = true; return; }
    const s = row.sp;
    const parent = s.parentId !== null && this.world ? this.world.species.get(s.parentId) : null;
    this.tip.hidden = false;
    this.tip.style.left = e.clientX + 14 + 'px';
    this.tip.style.top = e.clientY + 10 + 'px';
    this.tip.innerHTML = `<i style="color:hsl(${s.hue},80%,65%)">${s.name}</i><br>
      origin t=${s.born}${s.extinct !== null ? ` · extinct t=${s.extinct}` : ' · <b>alive</b>'}<br>
      now ${s.count} · peak ${s.peak} · total born ${s.totalBorn}<br>
      ${parent ? `ancestor: <i>${parent.name}</i>` : 'root lineage'}`;
  }
}
