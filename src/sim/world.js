import { createRng } from '../core/rng.js';
import { makeConfig } from '../core/config.js';
import { SpatialHash } from '../core/spatial.js';
import { wrap, wrapDelta, clamp, normAngle, TAU } from '../core/math.js';
import { Genome } from '../neat/genome.js';
import { InnovationTracker } from '../neat/innovation.js';
import { Creature, N_IN, N_OUT, SECTORS } from './creature.js';
import { SpeciesRegistry } from './species.js';
import { Environment } from './environment.js';
import { Stats } from './stats.js';

/**
 * The world: a toroidal 2-D ecosystem in which neural agents forage, fight,
 * signal and reproduce. There is NO fitness function — selection emerges
 * purely from differential survival and reproduction under energy scarcity.
 */
export class World {
  constructor(overrides = {}, { restore = false } = {}) {
    this.cfg = makeConfig(overrides);
    this.rng = createRng(this.cfg.seed);
    this.tick = 0;
    this.nextId = 1;
    this.creatures = [];
    this.plants = [];
    this.meat = [];
    this.events = [];
    this.hallOfFame = [];
    this.totals = { births: 0, deaths: 0, kills: 0, speciations: 0, extinctions: 0, abiogenesis: 0 };
    this.milestones = {};
    this.tracker = new InnovationTracker(N_IN + 1 + N_OUT, 0);
    this.env = new Environment(this.cfg, this.rng);
    this.species = new SpeciesRegistry(this.cfg, this.rng);
    this.stats = new Stats(this.cfg);
    const cell = 70;
    this.plantHash = new SpatialHash(this.cfg.width, this.cfg.height, cell);
    this.meatHash = new SpatialHash(this.cfg.width, this.cfg.height, cell);
    this.creatureHash = new SpatialHash(this.cfg.width, this.cfg.height, cell);
    this._births = [];
    if (!restore) this.populate();
  }

  // ------------------------------------------------------------------ setup
  populate() {
    const c = this.cfg;
    const target = Math.floor(c.maxPlants * c.initialPlantFill);
    let guard = 0;
    while (this.plants.length < target && guard++ < target * 50) this.trySpawnPlant();
    for (let i = 0; i < c.initialCreatures; i++) this.spawnRandom();
    this.log('genesis', `Primordial soup seeded with ${c.initialCreatures} random neural organisms.`);
  }

  trySpawnPlant() {
    const x = this.rng() * this.cfg.width, y = this.rng() * this.cfg.height;
    if (this.rng() < this.env.fertility(x, y)) {
      this.plants.push({ x, y, e: this.cfg.plantEnergy * (0.7 + this.rng() * 0.6), eaten: false });
      return true;
    }
    return false;
  }

  spawnRandom(fromHall = false) {
    const rng = this.rng;
    let genome;
    if (fromHall && this.hallOfFame.length) {
      genome = Genome.fromJSON(rng.pick(this.hallOfFame).genome).mutate(rng, this.tracker, this.cfg.mutation);
    } else {
      genome = Genome.create(N_IN, N_OUT, rng, this.tracker, this.cfg.initialDensity);
    }
    const [sp, isNew] = this.species.assign(genome, null, this.tick);
    if (isNew && this.tick > 0) this.onSpeciation(sp);
    const cr = new Creature({
      id: this.nextId++, genome, x: rng() * this.cfg.width, y: rng() * this.cfg.height,
      angle: rng() * TAU, energy: this.cfg.reproduceEnergy * 0.75, speciesId: sp.id, generation: 0, born: this.tick,
    });
    this.species.onBirth(sp);
    this.creatures.push(cr);
    this.totals.abiogenesis++;
    return cr;
  }

  // ------------------------------------------------------------------ main loop
  step() {
    const cfg = this.cfg, rng = this.rng;
    this.tick++;
    this.env.update(this.tick);

    // resources
    if (this.plants.length < cfg.maxPlants) {
      for (let i = 0; i < cfg.plantSpawnAttempts; i++) this.trySpawnPlant();
    }

    // spatial indices
    this.plantHash.clear(); this.meatHash.clear(); this.creatureHash.clear();
    for (const p of this.plants) this.plantHash.insert(p);
    for (const m of this.meat) this.meatHash.insert(m);
    for (const c of this.creatures) this.creatureHash.insert(c);

    // sense -> think -> act
    const season = this.env.season(this.tick);
    for (const c of this.creatures) {
      if (c.dead) continue;
      this.sense(c, season);
      const out = c.brain.activate(c.inputs);
      this.act(c, out);
    }

    // bookkeeping
    const survivors = [];
    for (const c of this.creatures) {
      if (c.dead) this.onDeath(c);
      else survivors.push(c);
    }
    for (const b of this._births) survivors.push(b);
    this._births.length = 0;
    this.creatures = survivors;

    this.plants = this.plants.filter((p) => !p.eaten);
    const decay = cfg.meatDecay;
    this.meat = this.meat.filter((m) => (m.e *= decay) > 1);

    // extinction guard: re-seed from the hall of fame (with some fresh random immigrants)
    while (this.creatures.length < cfg.minCreatures) {
      this.spawnRandom(rng() < 0.7);
    }
    if (this.tick % cfg.statsInterval === 0) this.stats.record(this);
    this.checkMilestones();
  }

  // ------------------------------------------------------------------ perception
  sense(c, season) {
    const cfg = this.cfg, W = cfg.width, H = cfg.height;
    const inp = c.inputs;
    inp.fill(0);
    const t = c.genome.traits;
    const range = t.senseRange, r2 = range * range, half = t.fov / 2;
    const reach = c.radius + 4;

    const sectorOf = (dx, dy) => {
      const a = normAngle(Math.atan2(dy, dx) - c.angle);
      if (a < -half || a > half) return -1;
      return Math.min(SECTORS - 1, Math.floor(((a + half) / t.fov) * SECTORS));
    };

    // plants (also handles grazing on contact)
    const plantEff = 1 - t.diet;
    this.plantHash.query(c.x, c.y, range, (p) => {
      if (p.eaten) return;
      const dx = wrapDelta(p.x - c.x, W), dy = wrapDelta(p.y - c.y, H);
      const d2 = dx * dx + dy * dy;
      if (d2 > r2) return;
      const d = Math.sqrt(d2);
      if (d < reach && plantEff > 0.05) {
        p.eaten = true;
        c.energy += p.e * plantEff;
        c.foodEaten++;
        return;
      }
      const s = sectorOf(dx, dy);
      if (s >= 0) { const v = 1 - d / range; if (v > inp[s]) inp[s] = v; }
    });

    // carrion (scavenging on contact)
    const meatEff = cfg.predation ? t.diet : 0;
    this.meatHash.query(c.x, c.y, range, (m) => {
      if (m.e <= 1) return;
      const dx = wrapDelta(m.x - c.x, W), dy = wrapDelta(m.y - c.y, H);
      const d2 = dx * dx + dy * dy;
      if (d2 > r2) return;
      const d = Math.sqrt(d2);
      if (d < reach + 3 && meatEff > 0.15) {
        const bite = Math.min(m.e, 6 * c.size);
        m.e -= bite;
        c.energy += bite * meatEff * this.cfg.meatEfficiency;
        c.foodEaten++;
      }
      const s = sectorOf(dx, dy);
      if (s >= 0) { const v = 1 - d / range; if (v > inp[SECTORS + s]) inp[SECTORS + s] = v; }
    });

    // other agents
    let nearest = null, nearestD2 = Infinity;
    this.creatureHash.query(c.x, c.y, range, (o) => {
      if (o === c || o.dead) return;
      const dx = wrapDelta(o.x - c.x, W), dy = wrapDelta(o.y - c.y, H);
      const d2 = dx * dx + dy * dy;
      if (d2 > r2) return;
      if (d2 < nearestD2) { nearestD2 = d2; nearest = o; }
      const s = sectorOf(dx, dy);
      if (s >= 0) { const v = 1 - Math.sqrt(d2) / range; if (v > inp[2 * SECTORS + s]) inp[2 * SECTORS + s] = v; }
    });
    c.nearest = nearest;

    let k = 3 * SECTORS;
    if (nearest) {
      inp[k] = nearest.speciesId === c.speciesId ? 1 : -1;
      inp[k + 1] = clamp(nearest.size / c.size - 1, -1, 1);
      inp[k + 2] = cfg.communication ? nearest.signal : 0;
    }
    k += 3;
    const maxE = cfg.maxEnergy * c.size;
    inp[k++] = c.energy / maxE;
    inp[k++] = c.health / c.maxHealth;
    inp[k++] = c.speed / this.maxSpeed(c);
    inp[k++] = c.age / this.lifespan(c);
    inp[k++] = this.env.fertility(c.x, c.y);
    inp[k++] = season;
    inp[k++] = c.pain;
    inp[k++] = cfg.memory ? c.memory[0] : 0;
    inp[k++] = cfg.memory ? c.memory[1] : 0;
  }

  maxSpeed(c) { return 2.8 / Math.sqrt(c.size); }
  lifespan(c) { return this.cfg.baseLifespan * (0.75 + 0.25 * c.size); }

  // ------------------------------------------------------------------ action
  act(c, out) {
    const cfg = this.cfg, rng = this.rng;
    const t = c.genome.traits;

    // locomotion
    c.angle = normAngle(c.angle + out[0] * 0.16);
    const target = out[1] > 0 ? out[1] * this.maxSpeed(c) : out[1] * this.maxSpeed(c) * 0.3;
    c.speed += (target - c.speed) * 0.2;
    c.x = wrap(c.x + Math.cos(c.angle) * c.speed, cfg.width);
    c.y = wrap(c.y + Math.sin(c.angle) * c.speed, cfg.height);

    // metabolism: Kleiber's law (∝ mass^0.75) + locomotion + cost of having a brain
    const brain = c.genome.enabledCount * cfg.brainCostPerConn + c.genome.hiddenCount * cfg.brainCostPerNode;
    c.brainCost = brain;
    c.energy -= cfg.baseMetabolism * Math.pow(c.size, 0.75) + cfg.moveCost * Math.abs(c.speed) * c.size * 0.5 + brain;

    // communication & memory
    c.signal = cfg.communication ? out[4] : 0;
    if (cfg.memory) { c.memory[0] = out[5]; c.memory[1] = out[6]; }

    // predation
    c.attacking = 0;
    if (cfg.predation && out[2] > 0.25) {
      const intensity = out[2];
      c.attacking = intensity;
      c.energy -= cfg.attackCost * intensity * c.size;
      const v = c.nearest;
      if (v && !v.dead) {
        const dx = wrapDelta(v.x - c.x, cfg.width), dy = wrapDelta(v.y - c.y, cfg.height);
        const d = Math.hypot(dx, dy);
        const facing = Math.abs(normAngle(Math.atan2(dy, dx) - c.angle)) < 0.9;
        if (facing && d < c.radius + v.radius + 4) {
          const dmg = cfg.attackDamage * intensity * c.size * (0.3 + t.diet * 1.4) / Math.sqrt(v.size);
          v.health -= dmg;
          v.pain = 1;
          if (v.health <= 0 && !v.dead) {
            v.dead = true;
            v.killedBy = c.speciesId;
            c.kills++;
            this.totals.kills++;
          }
        }
      }
    }
    c.pain *= 0.9;

    // healing when well-fed
    if (c.health < c.maxHealth && c.energy > cfg.reproduceEnergy * 0.4) {
      c.health = Math.min(c.maxHealth, c.health + 0.003);
      c.energy -= 0.02;
    }

    // reproduction (the network decides WHEN)
    c.cooldown--;
    const repThreshold = cfg.reproduceEnergy * c.size;
    if (out[3] > 0 && c.energy > repThreshold && c.age > cfg.maturityAge && c.cooldown <= 0 &&
        this.creatures.length + this._births.length < cfg.maxCreatures) {
      this.reproduce(c);
    }

    c.energy = Math.min(c.energy, cfg.maxEnergy * c.size);
    c.age++;
    if (c.energy <= 0 || c.age > this.lifespan(c) || c.health <= 0) c.dead = true;
    void rng;
  }

  reproduce(parent) {
    const cfg = this.cfg, rng = this.rng;
    let mate = null;
    if (cfg.sexual && parent.nearest && parent.nearest.speciesId === parent.speciesId && !parent.nearest.dead &&
        parent.nearest.age > cfg.maturityAge) {
      const n = parent.nearest;
      const d = Math.hypot(wrapDelta(n.x - parent.x, cfg.width), wrapDelta(n.y - parent.y, cfg.height));
      if (d < 90) mate = n;
    }
    let genome = mate && rng() < 0.75 ? Genome.crossover(parent.genome, mate.genome, rng) : parent.genome.clone();
    genome.mutate(rng, this.tracker, cfg.mutation);

    const invest = parent.energy * 0.5;
    parent.energy -= invest;
    parent.children++;
    parent.cooldown = 120;
    if (mate) mate.children++;

    const [sp, isNew] = this.species.assign(genome, parent.speciesId, this.tick);
    const back = parent.angle + Math.PI + rng.gauss() * 0.6;
    const child = new Creature({
      id: this.nextId++, genome,
      x: wrap(parent.x + Math.cos(back) * (parent.radius + 8), cfg.width),
      y: wrap(parent.y + Math.sin(back) * (parent.radius + 8), cfg.height),
      angle: rng() * TAU, energy: invest * 0.9, speciesId: sp.id,
      generation: Math.max(parent.generation, mate ? mate.generation : 0) + 1,
      parentId: parent.id, born: this.tick,
    });
    this.species.onBirth(sp);
    this.checkEstablished(sp);
    this._births.push(child);
    this.totals.births++;
    if (isNew) this.onSpeciation(sp);
  }

  // ------------------------------------------------------------------ lifecycle events
  onDeath(c) {
    this.totals.deaths++;
    const e = this.cfg.corpseEnergy * c.size + Math.max(0, c.energy) * 0.7;
    this.meat.push({ x: c.x, y: c.y, e });
    const sp = this.species.get(c.speciesId);
    if (this.species.onDeath(sp, this.tick)) {
      this.totals.extinctions++;
      if (sp.peak >= 12) this.log('extinction', `${sp.name} went extinct after ${this.tick - sp.born} ticks (peak ${sp.peak}).`, sp.id);
    }
    // hall of fame for re-seeding
    const legacy = c.legacy;
    const hof = this.hallOfFame;
    if (hof.length < 24 || legacy > hof[hof.length - 1].legacy) {
      hof.push({ legacy, genome: c.genome.toJSON(), speciesId: c.speciesId });
      hof.sort((a, b) => b.legacy - a.legacy);
      if (hof.length > 24) hof.length = 24;
    }
  }

  onSpeciation(sp) {
    this.totals.speciations++;
  }

  /** A species is only announced once it is ecologically established (avoids logging transient mutants). */
  checkEstablished(sp) {
    if (sp.established || sp.count < 8) return;
    sp.established = true;
    const parent = sp.parentId !== null ? this.species.get(sp.parentId) : null;
    const niche = sp.rep.traits.diet > 0.6 ? 'a carnivore' : sp.rep.traits.diet < 0.3 ? 'a herbivore' : 'an omnivore';
    this.log('speciation', parent
      ? `${sp.name} (${niche}) diverged from ${parent.name} and became established.`
      : `${sp.name} (${niche}) arose de novo and became established.`, sp.id);
  }

  checkMilestones() {
    if (this.tick % 50) return;
    const m = this.milestones;
    const cs = this.creatures;
    const note = (key, text) => { if (!m[key]) { m[key] = this.tick; this.log('milestone', text); } };
    const carn = cs.filter((c) => c.genome.traits.diet > 0.6).length;
    if (carn >= 10) note('predators', `Predation established: ${carn} organisms are now obligate carnivores.`);
    const maxGen = cs.reduce((a, c) => Math.max(a, c.generation), 0);
    for (const g of [10, 50, 100, 250, 500, 1000]) if (maxGen >= g) note('gen' + g, `Lineages reached generation ${g}.`);
    const deep = cs.reduce((a, c) => Math.max(a, c.genome.hiddenCount), 0);
    for (const h of [3, 8, 15]) if (deep >= h) note('hidden' + h, `A brain with ${h}+ evolved hidden neurons appeared.`);
    if (this.species.alive.size >= 10) note('radiation', `Adaptive radiation: ${this.species.alive.size} species coexist.`);
  }

  log(type, text, speciesId = null) {
    this.events.push({ tick: this.tick, type, text, speciesId });
    if (this.events.length > 400) this.events.splice(0, this.events.length - 400);
  }

  // ------------------------------------------------------------------ interventions
  meteor(x, y, radius = 300) {
    let killed = 0;
    for (const c of this.creatures) {
      const d = Math.hypot(wrapDelta(c.x - x, this.cfg.width), wrapDelta(c.y - y, this.cfg.height));
      if (d < radius && this.rng() < 0.85) { c.dead = true; killed++; }
    }
    for (const p of this.plants) {
      if (Math.hypot(wrapDelta(p.x - x, this.cfg.width), wrapDelta(p.y - y, this.cfg.height)) < radius) p.eaten = true;
    }
    this.log('catastrophe', `Meteor impact! ${killed} organisms perished.`);
    return killed;
  }

  setDrought(factor) {
    this.env.droughtFactor = factor;
    this.log('catastrophe', factor < 1 ? `Ice age begins — global fertility ×${factor}.` : 'The climate recovers.');
  }

  // ------------------------------------------------------------------ queries
  creatureAt(x, y, r = 20) {
    let best = null, bd = r;
    for (const c of this.creatures) {
      const d = Math.hypot(wrapDelta(c.x - x, this.cfg.width), wrapDelta(c.y - y, this.cfg.height)) - c.radius;
      if (d < bd) { bd = d; best = c; }
    }
    return best;
  }

  // ------------------------------------------------------------------ persistence
  toJSON() {
    return {
      format: 'primordia/1',
      cfg: this.cfg,
      tick: this.tick,
      nextId: this.nextId,
      rng: this.rng.getState(),
      tracker: this.tracker.toJSON(),
      env: this.env.toJSON(),
      species: this.species.toJSON(),
      creatures: this.creatures.map((c) => c.toJSON()),
      plants: this.plants,
      meat: this.meat,
      events: this.events,
      hallOfFame: this.hallOfFame,
      totals: this.totals,
      milestones: this.milestones,
      stats: this.stats.toJSON(),
    };
  }

  static fromJSON(o) {
    if (o.format !== 'primordia/1') throw new Error('Unrecognised save format');
    const w = new World(o.cfg, { restore: true });
    w.tick = o.tick;
    w.nextId = o.nextId;
    w.rng.setState(o.rng);
    w.tracker = InnovationTracker.fromJSON(o.tracker);
    w.env.load(o.env);
    w.env.update(w.tick);
    w.species = SpeciesRegistry.fromJSON(o.species, w.cfg, w.rng);
    w.creatures = o.creatures.map((d) => {
      const c = new Creature({ ...d, genome: Genome.fromJSON(d.genome) });
      const { genome, ...state } = d;
      Object.assign(c, state);
      return c;
    });
    w.plants = o.plants.map((p) => ({ ...p }));
    w.meat = o.meat.map((m) => ({ ...m }));
    w.events = o.events;
    w.hallOfFame = o.hallOfFame;
    w.totals = o.totals;
    w.milestones = o.milestones;
    w.stats = Stats.fromJSON(o.stats, w.cfg);
    return w;
  }
}
