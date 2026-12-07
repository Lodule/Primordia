import { Genome } from '../neat/genome.js';

const ON = ['vel', 'cor', 'myr', 'ax', 'thal', 'pyr', 'zen', 'lum', 'quor', 'brem', 'syl', 'nox', 'cal', 'ter', 'vor', 'ith', 'gal', 'oph', 'rhu', 'cyn'];
const MID = ['a', 'i', 'o', 'e', 'u', 'ae', 'ia', 'or', 'en', 'ul'];
const GEN_END = ['x', 'us', 'on', 'ix', 'ops', 'ella', 'ium', 'ara', 'eon', 'yx'];
const SP_END = ['ae', 'is', 'um', 'ensis', 'ata', 'ii', 'ora', 'ica', 'ans', 'ens'];
const cap = (s) => s[0].toUpperCase() + s.slice(1);

function genusName(rng) { return cap(rng.pick(ON) + rng.pick(MID) + rng.pick(GEN_END)); }
function epithet(rng) { return rng.pick(ON) + rng.pick(MID) + (rng() < 0.4 ? rng.pick(ON) : '') + rng.pick(SP_END); }

/**
 * Open-ended speciation with an explicit phylogeny. Each newborn is compared
 * with the founding representative of its parent's species; if it has drifted
 * past the compatibility threshold it founds a daughter species. The resulting
 * parent pointers ARE the tree of life of the run.
 */
export class SpeciesRegistry {
  constructor(cfg, rng) {
    this.cfg = cfg;
    this.rng = rng;
    this.list = [];       // all species ever (index = id)
    this.alive = new Set();
  }

  get(id) { return this.list[id]; }

  create(genome, parent, tick) {
    const rng = this.rng;
    const depth = parent ? parent.depth + 1 : 0;
    const newGenus = !parent || depth % 4 === 0;
    const sp = {
      id: this.list.length,
      parentId: parent ? parent.id : null,
      rep: genome.clone(),
      hue: parent ? (parent.hue + rng.gauss() * 38 + 360) % 360 : rng() * 360,
      genus: newGenus ? genusName(rng) : parent.genus,
      epithet: epithet(rng),
      depth,
      born: tick,
      extinct: null,
      count: 0,
      peak: 0,
      totalBorn: 0,
      meanDiet: genome.traits.diet,
    };
    sp.name = `${sp.genus} ${sp.epithet}`;
    this.list.push(sp);
    this.alive.add(sp.id);
    return sp;
  }

  /** Returns [species, isNew]. */
  assign(genome, parentSpeciesId, tick) {
    const k = this.cfg.compat, thr = this.cfg.speciationThreshold;
    if (parentSpeciesId !== null && parentSpeciesId !== undefined) {
      const sp = this.list[parentSpeciesId];
      if (Genome.distance(genome, sp.rep, k) < thr) return [sp, false];
      return [this.create(genome, sp, tick), true];
    }
    // abiogenesis / immigrant: join the closest living species if compatible
    let best = null, bestD = Infinity;
    for (const id of this.alive) {
      const d = Genome.distance(genome, this.list[id].rep, k);
      if (d < bestD) { bestD = d; best = this.list[id]; }
    }
    if (best && bestD < thr) return [best, false];
    return [this.create(genome, null, tick), true];
  }

  onBirth(sp) {
    sp.count++;
    sp.totalBorn++;
    if (sp.count > sp.peak) sp.peak = sp.count;
  }

  /** Returns true if this death made the species extinct. */
  onDeath(sp, tick) {
    sp.count--;
    if (sp.count <= 0 && sp.extinct === null) {
      sp.extinct = tick;
      this.alive.delete(sp.id);
      return true;
    }
    return false;
  }

  toJSON() {
    return this.list.map((s) => ({ ...s, rep: s.rep.toJSON() }));
  }
  static fromJSON(arr, cfg, rng) {
    const r = new SpeciesRegistry(cfg, rng);
    r.list = arr.map((s) => ({ ...s, rep: Genome.fromJSON(s.rep) }));
    for (const s of r.list) if (s.extinct === null) r.alive.add(s.id);
    return r;
  }
}
