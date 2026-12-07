import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRng } from '../src/core/rng.js';
import { makeConfig } from '../src/core/config.js';
import { Genome } from '../src/neat/genome.js';
import { Network } from '../src/neat/network.js';
import { InnovationTracker } from '../src/neat/innovation.js';

const cfg = makeConfig();
const N_IN = 6, N_OUT = 3;
const fresh = (seed = 1) => {
  const rng = createRng(seed);
  const tracker = new InnovationTracker(N_IN + 1 + N_OUT);
  return { rng, tracker, g: Genome.create(N_IN, N_OUT, rng, tracker, 0.5) };
};
const heavy = { ...cfg.mutation, addConn: 0.9, addNode: 0.5, toggle: 0.2, activation: 0.3 };

function isAcyclic(g) {
  const net = new Network(g);
  const compute = g.nodes.filter((n) => n.type === 'hidden' || n.type === 'output').length;
  return net.order.length === compute; // Kahn's algorithm orders every node iff the graph is a DAG
}

test('rng is deterministic and serialisable', () => {
  const a = createRng(99), b = createRng(99);
  for (let i = 0; i < 100; i++) assert.equal(a(), b());
  a.gauss();
  const st = a.getState();
  const x = [a(), a.gauss(), a()];
  a.setState(st);
  assert.deepEqual([a(), a.gauss(), a()], x);
});

test('heavy structural mutation never creates a cycle', () => {
  const { rng, tracker, g } = fresh(3);
  for (let i = 0; i < 400; i++) {
    g.mutate(rng, tracker, heavy);
    assert.ok(isAcyclic(g), `cycle after mutation ${i}`);
  }
  assert.ok(g.hiddenCount > 10, 'topology should have grown');
});

test('genes stay sorted by innovation and unique', () => {
  const { rng, tracker, g } = fresh(4);
  for (let i = 0; i < 200; i++) g.mutate(rng, tracker, heavy);
  const ids = g.conns.map((c) => c.innov);
  assert.deepEqual(ids, [...ids].sort((a, b) => a - b));
  assert.equal(new Set(ids).size, ids.length);
  const pairs = g.conns.map((c) => c.from + ':' + c.to);
  assert.equal(new Set(pairs).size, pairs.length);
});

test('every connection references an existing node', () => {
  const { rng, tracker, g } = fresh(5);
  for (let i = 0; i < 200; i++) g.mutate(rng, tracker, heavy);
  const ids = new Set(g.nodes.map((n) => n.id));
  for (const c of g.conns) { assert.ok(ids.has(c.from)); assert.ok(ids.has(c.to)); }
});

test('crossover child is valid and inherits dominant topology', () => {
  const { rng, tracker, g: a } = fresh(6);
  const b = a.clone();
  for (let i = 0; i < 80; i++) { a.mutate(rng, tracker, heavy); b.mutate(rng, tracker, heavy); }
  const child = Genome.crossover(a, b, rng);
  assert.deepEqual(child.conns.map((c) => c.innov), a.conns.map((c) => c.innov));
  assert.ok(isAcyclic(child));
  for (const k of Object.keys(a.traits)) assert.ok(Number.isFinite(child.traits[k]));
});

test('compatibility distance is a semimetric', () => {
  const { rng, tracker, g: a } = fresh(7);
  const b = a.clone();
  for (let i = 0; i < 30; i++) b.mutate(rng, tracker, heavy);
  assert.equal(Genome.distance(a, a, cfg.compat), 0);
  const d1 = Genome.distance(a, b, cfg.compat), d2 = Genome.distance(b, a, cfg.compat);
  assert.ok(Math.abs(d1 - d2) < 1e-12);
  assert.ok(d1 > 0);
});

test('network output is bounded and finite', () => {
  const { rng, tracker, g } = fresh(8);
  for (let i = 0; i < 100; i++) g.mutate(rng, tracker, heavy);
  const net = new Network(g);
  for (let t = 0; t < 50; t++) {
    const out = net.activate(Array.from({ length: N_IN }, () => rng.gauss() * 3));
    for (const v of out) { assert.ok(Number.isFinite(v)); assert.ok(v >= -1 && v <= 1); }
  }
});

test('split of the same gene reuses the historical node id across genomes', () => {
  const { tracker, g } = fresh(9);
  const a = g.clone(), b = g.clone();
  const target = g.conns[0];
  const idA = tracker.split(target.innov, a), idB = tracker.split(target.innov, b);
  assert.equal(idA, idB);
});
