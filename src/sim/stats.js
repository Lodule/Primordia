/**
 * Time-series recorder. Samples macro-ecological observables and per-species
 * abundances (for Muller plots). Uses adaptive down-sampling so memory stays
 * bounded for arbitrarily long runs.
 */
export const SERIES = [
  'tick', 'population', 'species', 'plants', 'meat', 'carnivores', 'herbivores',
  'meanDiet', 'meanSize', 'meanSense', 'meanConns', 'meanHidden', 'meanMutRate',
  'meanGeneration', 'maxGeneration', 'signalVar', 'births', 'deaths', 'kills', 'speciations', 'extinctions',
];

export class Stats {
  constructor(cfg) {
    this.cfg = cfg;
    this.samples = [];      // rows of SERIES
    this.abundance = [];    // [{tick, counts: {speciesId: n}}]
    this.stride = 1;
    this._skip = 0;
  }

  record(world) {
    if (this._skip++ % this.stride !== 0) return;
    const cs = world.creatures;
    const n = cs.length || 1;
    let diet = 0, size = 0, sense = 0, conns = 0, hidden = 0, mr = 0, gen = 0, maxGen = 0, carn = 0, herb = 0, sig = 0, sig2 = 0;
    const counts = {};
    for (const c of cs) {
      const t = c.genome.traits;
      diet += t.diet; size += t.size; sense += t.senseRange; mr += t.mutationRate;
      conns += c.genome.enabledCount; hidden += c.genome.hiddenCount;
      gen += c.generation; if (c.generation > maxGen) maxGen = c.generation;
      if (t.diet > 0.6) carn++; else if (t.diet < 0.3) herb++;
      sig += c.signal; sig2 += c.signal * c.signal;
      counts[c.speciesId] = (counts[c.speciesId] || 0) + 1;
    }
    const T = world.totals;
    this.samples.push({
      tick: world.tick, population: cs.length, species: world.species.alive.size,
      plants: world.plants.length, meat: world.meat.length, carnivores: carn, herbivores: herb,
      meanDiet: diet / n, meanSize: size / n, meanSense: sense / n, meanConns: conns / n, meanHidden: hidden / n,
      meanMutRate: mr / n, meanGeneration: gen / n, maxGeneration: maxGen,
      signalVar: sig2 / n - (sig / n) ** 2,
      births: T.births, deaths: T.deaths, kills: T.kills, speciations: T.speciations, extinctions: T.extinctions,
    });
    this.abundance.push({ tick: world.tick, counts });
    if (this.samples.length > this.cfg.maxSamples) {
      this.samples = this.samples.filter((_, i) => i % 2 === 0);
      this.abundance = this.abundance.filter((_, i) => i % 2 === 0);
      this.stride *= 2;
    }
  }

  get last() { return this.samples[this.samples.length - 1]; }

  toCSV() {
    const rows = [SERIES.join(',')];
    for (const s of this.samples) rows.push(SERIES.map((k) => (Number.isInteger(s[k]) ? s[k] : (+s[k]).toFixed(5))).join(','));
    return rows.join('\n');
  }

  toJSON() { return { samples: this.samples, abundance: this.abundance, stride: this.stride, skip: this._skip }; }
  static fromJSON(o, cfg) {
    const s = new Stats(cfg);
    s.samples = o.samples; s.abundance = o.abundance; s.stride = o.stride; s._skip = o.skip;
    return s;
  }
}
