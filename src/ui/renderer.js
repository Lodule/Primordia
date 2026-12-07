import { wrapDelta, TAU } from '../core/math.js';
import { SECTORS } from '../sim/creature.js';

/** Canvas renderer for the world with a pan/zoom camera. */
export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.cam = { x: 0, y: 0, zoom: 0.5 };
    this.field = document.createElement('canvas');
    this.field.width = 120; this.field.height = 75;
    this.fieldTick = -1e9;
    this.dpr = 1;
  }

  resize() {
    const r = this.canvas.getBoundingClientRect();
    this.dpr = window.devicePixelRatio || 1;
    this.canvas.width = Math.max(1, Math.round(r.width * this.dpr));
    this.canvas.height = Math.max(1, Math.round(r.height * this.dpr));
    this.w = r.width; this.h = r.height;
  }

  fit(world) {
    this.resize();
    const { width, height } = world.cfg;
    this.cam.zoom = Math.min(this.w / width, this.h / height) * 0.98;
    this.cam.x = width / 2; this.cam.y = height / 2;
  }

  toWorld(sx, sy) {
    return { x: (sx - this.w / 2) / this.cam.zoom + this.cam.x, y: (sy - this.h / 2) / this.cam.zoom + this.cam.y };
  }

  zoomAt(sx, sy, factor) {
    const before = this.toWorld(sx, sy);
    this.cam.zoom = Math.min(8, Math.max(0.15, this.cam.zoom * factor));
    const after = this.toWorld(sx, sy);
    this.cam.x += before.x - after.x;
    this.cam.y += before.y - after.y;
  }

  updateField(world) {
    const f = this.field, g = f.getContext('2d');
    const img = g.createImageData(f.width, f.height);
    const sx = world.cfg.width / f.width, sy = world.cfg.height / f.height;
    for (let y = 0; y < f.height; y++) {
      for (let x = 0; x < f.width; x++) {
        const v = world.env.fertility((x + 0.5) * sx, (y + 0.5) * sy);
        const i = (y * f.width + x) * 4;
        img.data[i] = 10 + v * 20;
        img.data[i + 1] = 20 + v * 70;
        img.data[i + 2] = 24 + v * 50;
        img.data[i + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);
  }

  draw(world, selected, opts) {
    const ctx = this.ctx, { zoom } = this.cam, dpr = this.dpr;
    const { width: W, height: H } = world.cfg;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#05070a';
    ctx.fillRect(0, 0, this.w, this.h);
    ctx.setTransform(zoom * dpr, 0, 0, zoom * dpr, (this.w / 2 - this.cam.x * zoom) * dpr, (this.h / 2 - this.cam.y * zoom) * dpr);

    // fertility landscape
    if (opts.field) {
      if (world.tick - this.fieldTick > 40 || world.tick < this.fieldTick) { this.updateField(world); this.fieldTick = world.tick; }
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(this.field, 0, 0, W, H);
    } else {
      ctx.fillStyle = '#0a0f15';
      ctx.fillRect(0, 0, W, H);
    }
    ctx.strokeStyle = '#1e2633';
    ctx.lineWidth = 2 / zoom;
    ctx.strokeRect(0, 0, W, H);

    // plants
    ctx.fillStyle = '#7dffa8';
    const ps = Math.max(2.4, 1.6 / zoom);
    for (const p of world.plants) ctx.fillRect(p.x - ps / 2, p.y - ps / 2, ps, ps);

    // carrion
    ctx.fillStyle = '#ff6b5e';
    for (const m of world.meat) {
      const s = Math.min(7, 1.5 + Math.sqrt(m.e) * 0.6);
      ctx.fillRect(m.x - s / 2, m.y - s / 2, s, s);
    }

    // vision of the selected organism
    if (selected && !selected.dead && opts.vision) this.drawVision(ctx, selected, world);

    // organisms
    for (const c of world.creatures) {
      const sp = world.species.get(c.speciesId);
      const hue = sp ? sp.hue : 0;
      const t = c.genome.traits;
      const r = c.radius;
      if (opts.signal && Math.abs(c.signal) > 0.35) {
        ctx.fillStyle = c.signal > 0 ? `rgba(73,214,255,${(Math.abs(c.signal) - 0.35) * 0.5})` : `rgba(255,181,71,${(Math.abs(c.signal) - 0.35) * 0.5})`;
        ctx.beginPath(); ctx.arc(c.x, c.y, r * 2.2, 0, TAU); ctx.fill();
      }
      // carnivore spikes
      if (t.diet > 0.45) {
        ctx.strokeStyle = `rgba(255,93,115,${0.4 + t.diet * 0.6})`;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        for (let k = 0; k < 6; k++) {
          const a = c.angle + (k / 6) * TAU;
          ctx.moveTo(c.x + Math.cos(a) * r, c.y + Math.sin(a) * r);
          ctx.lineTo(c.x + Math.cos(a) * (r + 3 + t.diet * 3), c.y + Math.sin(a) * (r + 3 + t.diet * 3));
        }
        ctx.stroke();
      }
      ctx.fillStyle = `hsl(${hue},75%,${45 + 20 * Math.min(1, c.energy / 200)}%)`;
      ctx.beginPath(); ctx.arc(c.x, c.y, r, 0, TAU); ctx.fill();
      // mouth / heading
      ctx.strokeStyle = c.attacking ? '#ff3355' : 'rgba(5,7,10,.85)';
      ctx.lineWidth = c.attacking ? 2.5 : 1.8;
      ctx.beginPath();
      ctx.moveTo(c.x, c.y);
      ctx.lineTo(c.x + Math.cos(c.angle) * (r + (c.attacking ? 5 : 1)), c.y + Math.sin(c.angle) * (r + (c.attacking ? 5 : 1)));
      ctx.stroke();
      if (opts.highlightSpecies === c.speciesId) {
        ctx.strokeStyle = '#fff'; ctx.lineWidth = 1 / zoom;
        ctx.beginPath(); ctx.arc(c.x, c.y, r + 5, 0, TAU); ctx.stroke();
      }
    }

    if (selected && !selected.dead) {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2 / zoom;
      ctx.setLineDash([4 / zoom, 3 / zoom]);
      ctx.beginPath(); ctx.arc(selected.x, selected.y, selected.radius + 8, 0, TAU); ctx.stroke();
      ctx.setLineDash([]);
    }
    if (opts.meteorAt) {
      const m = opts.meteorAt;
      ctx.strokeStyle = 'rgba(255,93,115,.8)'; ctx.lineWidth = 2 / zoom;
      ctx.beginPath(); ctx.arc(m.x, m.y, 300, 0, TAU); ctx.stroke();
    }
  }

  drawVision(ctx, c, world) {
    const t = c.genome.traits, half = t.fov / 2, R = t.senseRange;
    for (let s = 0; s < SECTORS; s++) {
      const a0 = c.angle - half + (s / SECTORS) * t.fov, a1 = a0 + t.fov / SECTORS;
      const plant = c.inputs[s], meat = c.inputs[SECTORS + s], agent = c.inputs[2 * SECTORS + s];
      const g = Math.max(plant, meat, agent);
      const col = agent === g && agent > 0 ? '138,125,255' : meat === g && meat > 0 ? '255,107,94' : '125,255,168';
      ctx.fillStyle = `rgba(${col},${0.05 + g * 0.25})`;
      ctx.beginPath(); ctx.moveTo(c.x, c.y); ctx.arc(c.x, c.y, R, a0, a1); ctx.closePath(); ctx.fill();
    }
    ctx.strokeStyle = 'rgba(255,255,255,.25)';
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(c.x, c.y); ctx.arc(c.x, c.y, R, c.angle - half, c.angle + half); ctx.closePath(); ctx.stroke();
    if (c.nearest && !c.nearest.dead) {
      const n = c.nearest;
      ctx.strokeStyle = 'rgba(138,125,255,.6)';
      ctx.beginPath(); ctx.moveTo(c.x, c.y);
      ctx.lineTo(c.x + wrapDelta(n.x - c.x, world.cfg.width), c.y + wrapDelta(n.y - c.y, world.cfg.height));
      ctx.stroke();
    }
  }
}
