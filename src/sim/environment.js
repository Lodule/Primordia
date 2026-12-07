import { wrapDelta, clamp, TAU } from '../core/math.js';

/**
 * Non-stationary fertility landscape: drifting Gaussian "oases" modulated by
 * seasons. A moving optimum prevents evolution from settling into a single
 * equilibrium and is the main driver of open-ended adaptation.
 */
export class Environment {
  constructor(cfg, rng) {
    this.cfg = cfg;
    this.oases = [];
    for (let i = 0; i < cfg.oases; i++) {
      this.oases.push({
        cx: rng() * cfg.width,
        cy: rng() * cfg.height,
        orbit: 120 + rng() * 380,
        speed: (rng() < 0.5 ? -1 : 1) * (0.00012 + rng() * 0.00025),
        phase: rng() * TAU,
        r: 140 + rng() * 170,
        strength: 0.6 + rng() * 0.5,
        x: 0, y: 0,
      });
    }
    this.seasonFactor = 1;
    this.droughtFactor = 1; // user intervention ("ice age")
    this.update(0);
  }

  update(tick) {
    const c = this.cfg;
    for (const o of this.oases) {
      const a = o.phase + (c.climate ? tick * o.speed : 0);
      o.x = o.cx + Math.cos(a) * o.orbit;
      o.y = o.cy + Math.sin(a * 1.3) * o.orbit * 0.6;
    }
    this.seasonFactor = c.climate ? 1 + c.seasonAmplitude * Math.sin((tick / c.seasonLength) * TAU) : 1;
  }

  season(tick) { return Math.sin((tick / this.cfg.seasonLength) * TAU); }

  fertility(x, y) {
    const { width, height } = this.cfg;
    let f = 0.05;
    for (const o of this.oases) {
      const dx = wrapDelta(x - o.x, width), dy = wrapDelta(y - o.y, height);
      f += o.strength * Math.exp(-(dx * dx + dy * dy) / (2 * o.r * o.r));
    }
    return clamp(f * this.seasonFactor * this.droughtFactor, 0, 1);
  }

  toJSON() { return { oases: this.oases, droughtFactor: this.droughtFactor }; }
  load(o) { this.oases = o.oases.map((x) => ({ ...x })); this.droughtFactor = o.droughtFactor ?? 1; }
}
