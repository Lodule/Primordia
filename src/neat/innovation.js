/**
 * Global historical-marking registry (Stanley & Miikkulainen, 2002).
 * Identical structural mutations anywhere in the population receive the same
 * innovation number, which is what makes meaningful crossover between
 * topologically different networks possible.
 */
export class InnovationTracker {
  constructor(nextNodeId = 0, nextInnov = 0) {
    this.nextNodeId = nextNodeId;
    this.nextInnov = nextInnov;
    this.connMap = new Map();  // "from:to" -> innovation
    this.splitMap = new Map(); // innovation -> hidden node id created by splitting it
  }
  conn(from, to) {
    const key = from + ':' + to;
    let id = this.connMap.get(key);
    if (id === undefined) { id = this.nextInnov++; this.connMap.set(key, id); }
    return id;
  }
  split(innov, genome) {
    let id = this.splitMap.get(innov);
    if (id === undefined) { id = this.nextNodeId++; this.splitMap.set(innov, id); }
    // a genome that re-splits the same gene needs a fresh node
    if (genome.hasNode(id)) id = this.nextNodeId++;
    return id;
  }
  toJSON() {
    return { nextNodeId: this.nextNodeId, nextInnov: this.nextInnov, conn: [...this.connMap], split: [...this.splitMap] };
  }
  static fromJSON(o) {
    const t = new InnovationTracker(o.nextNodeId, o.nextInnov);
    t.connMap = new Map(o.conn);
    t.splitMap = new Map(o.split);
    return t;
  }
}
