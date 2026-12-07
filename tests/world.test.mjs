import { test } from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/sim/world.js';

const small = { seed: 11, width: 900, height: 600, initialCreatures: 60, maxPlants: 500, maxCreatures: 200 };
const fingerprint = (w) => JSON.stringify({
  tick: w.tick, n: w.creatures.length, sp: w.species.list.length,
  xs: w.creatures.slice(0, 20).map((c) => [c.id, c.x.toFixed(6), c.energy.toFixed(6)]),
  plants: w.plants.length, totals: w.totals,
});

test('simulation is bit-for-bit reproducible from a seed', () => {
  const a = new World(small), b = new World(small);
  for (let i = 0; i < 1500; i++) { a.step(); b.step(); }
  assert.equal(fingerprint(a), fingerprint(b));
});

test('different seeds diverge', () => {
  const a = new World(small), b = new World({ ...small, seed: 12 });
  for (let i = 0; i < 300; i++) { a.step(); b.step(); }
  assert.notEqual(fingerprint(a), fingerprint(b));
});

test('save → load → continue is identical to an uninterrupted run', () => {
  const a = new World(small);
  for (let i = 0; i < 800; i++) a.step();
  const b = World.fromJSON(JSON.parse(JSON.stringify(a)));
  for (let i = 0; i < 800; i++) { a.step(); b.step(); }
  assert.equal(fingerprint(a), fingerprint(b));
});

test('ecological invariants hold', () => {
  const w = new World(small);
  for (let i = 0; i < 2000; i++) {
    w.step();
    if (i % 100 === 0) {
      assert.ok(w.creatures.length >= w.cfg.minCreatures);
      assert.ok(w.creatures.length <= w.cfg.maxCreatures + w.cfg.minCreatures);
      for (const c of w.creatures) {
        assert.ok(!c.dead);
        assert.ok(c.x >= 0 && c.x < w.cfg.width && c.y >= 0 && c.y < w.cfg.height);
      }
    }
  }
  // species head-counts agree with the living population
  const counts = {};
  for (const c of w.creatures) counts[c.speciesId] = (counts[c.speciesId] || 0) + 1;
  for (const id of w.species.alive) assert.equal(w.species.get(id).count, counts[id] || 0);
  for (const id of Object.keys(counts)) assert.ok(w.species.alive.has(+id));
});

test('meteor intervention kills organisms in range', () => {
  const w = new World(small);
  w.step();
  const before = w.creatures.length;
  const killed = w.meteor(450, 300, 2000);
  w.step();
  assert.ok(killed > before * 0.5);
});
