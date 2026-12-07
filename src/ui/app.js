import { World } from '../sim/world.js';
import { Renderer } from './renderer.js';
import { BrainView } from './brainview.js';
import { ChartPanel, drawMuller } from './charts.js';
import { PhyloView } from './phylogeny.js';

const $ = (id) => document.getElementById(id);

const state = {
  world: null,
  running: true,
  speed: 4,
  selected: null,
  meteorArmed: false,
  meteorHover: null,
  iceAge: false,
  highlightSpecies: null,
  frame: 0,
  tps: 0,
  lastAbundance: -1,
  lastEventCount: -1,
  tab: 'organism',
};

const renderer = new Renderer($('world'));
const brainView = new BrainView($('brain'));
const charts = new ChartPanel($('charts'));
const phylo = new PhyloView($('phylo'), $('phylo-tip'));
phylo.onPick = (sp) => { state.highlightSpecies = state.highlightSpecies === sp.id ? null : sp.id; phylo.highlight = state.highlightSpecies; };

function newWorld(seed) {
  state.world = new World({ seed });
  attach();
}
function attach() {
  state.selected = null;
  state.highlightSpecies = null;
  state.lastAbundance = -1;
  state.lastEventCount = -1;
  state.iceAge = state.world.env.droughtFactor < 1;
  $('btn-iceage').classList.toggle('on', state.iceAge);
  $('seed').value = state.world.cfg.seed;
  phylo.world = state.world;
  renderer.fit(state.world);
  updatePanels(true);
}

// ---------------------------------------------------------------- main loop
let tickCounter = 0, tpsClock = performance.now();
function loop() {
  const w = state.world;
  if (state.running) {
    const budget = state.speed >= 999 ? 28 : 14;
    const t0 = performance.now();
    for (let i = 0; i < state.speed; i++) {
      w.step();
      tickCounter++;
      if (performance.now() - t0 > budget) break;
    }
  }
  if (state.selected?.dead) {
    const sp = w.species.get(state.selected.speciesId);
    w.log('death', `Observed organism #${state.selected.id} (${sp.name}) died at age ${state.selected.age}.`);
    state.selected = null;
  }
  if ($('ov-follow').checked && state.selected) {
    const c = state.selected;
    renderer.cam.x += (c.x - renderer.cam.x) * 0.2;
    renderer.cam.y += (c.y - renderer.cam.y) * 0.2;
    if (Math.abs(c.x - renderer.cam.x) > 400 || Math.abs(c.y - renderer.cam.y) > 400) { renderer.cam.x = c.x; renderer.cam.y = c.y; }
  }
  renderer.draw(w, state.selected, {
    field: $('ov-field').checked,
    signal: $('ov-signal').checked,
    vision: $('ov-vision').checked,
    highlightSpecies: state.highlightSpecies,
    meteorAt: state.meteorArmed ? state.meteorHover : null,
  });
  if (state.tab === 'organism' && state.selected) brainView.draw(state.selected);
  state.frame++;
  if (state.frame % 8 === 0) updatePanels(false);
  const now = performance.now();
  if (now - tpsClock > 1000) { state.tps = Math.round((tickCounter * 1000) / (now - tpsClock)); tickCounter = 0; tpsClock = now; }
  requestAnimationFrame(loop);
}

// ---------------------------------------------------------------- panels
function updatePanels(force) {
  const w = state.world;
  const maxGen = w.creatures.reduce((a, c) => Math.max(a, c.generation), 0);
  $('hud-tick').textContent = w.tick.toLocaleString();
  $('hud-pop').textContent = w.creatures.length;
  $('hud-species').textContent = w.species.alive.size;
  $('hud-gen').textContent = maxGen;
  const s = w.env.season(w.tick);
  $('hud-season').textContent = w.cfg.climate ? (s > 0.5 ? '☀ summer' : s < -0.5 ? '❄ winter' : s > 0 ? '✿ spring' : '❦ autumn') : 'static';
  $('hud-tps').textContent = state.running ? `${state.tps} t/s` : 'paused';

  if (state.tab === 'organism') updateOrganism();
  const ab = w.stats.abundance.length;
  if (force || ab !== state.lastAbundance) {
    state.lastAbundance = ab;
    drawMuller($('muller'), w);
    if (state.tab === 'ecology') charts.draw(w.stats.samples);
    if (state.tab === 'phylo') { phylo.draw(w); updateTopSpecies(); }
  }
  if (state.tab === 'chronicle' && (force || w.events.length !== state.lastEventCount || w.events.at(-1)?.tick !== state.lastEventTick)) {
    state.lastEventCount = w.events.length;
    state.lastEventTick = w.events.at(-1)?.tick;
    $('chronicle').innerHTML = w.events.slice().reverse().map((e) =>
      `<li class="${e.type}"><time>t=${e.tick.toLocaleString()} · ${e.type}</time>${e.text}</li>`).join('');
  }
}

function updateOrganism() {
  const c = state.selected, w = state.world;
  $('org-empty').hidden = !!c;
  $('org').hidden = !c;
  if (!c) return;
  const sp = w.species.get(c.speciesId);
  const t = c.genome.traits;
  $('org-swatch').style.background = `hsl(${sp.hue},75%,55%)`;
  $('org-swatch').style.color = `hsl(${sp.hue},75%,55%)`;
  $('org-name').textContent = sp.name;
  $('org-sub').textContent = `#${c.id} · generation ${c.generation} · ${t.diet > 0.6 ? 'carnivore' : t.diet < 0.3 ? 'herbivore' : 'omnivore'}`;
  const maxE = w.cfg.maxEnergy * c.size;
  $('bar-energy').style.width = `${Math.max(0, (c.energy / maxE) * 100)}%`;
  $('bar-health').style.width = `${Math.max(0, (c.health / c.maxHealth) * 100)}%`;
  $('bar-age').style.width = `${(c.age / w.lifespan(c)) * 100}%`;
  const kv = [
    ['energy', c.energy.toFixed(0)], ['age', c.age],
    ['diet', t.diet.toFixed(2)], ['size', t.size.toFixed(2)],
    ['sense range', t.senseRange.toFixed(0)], ['field of view', `${((t.fov * 180) / Math.PI).toFixed(0)}°`],
    ['mutation rate μ', t.mutationRate.toFixed(2)], ['offspring', c.children],
    ['kills', c.kills], ['meals', c.foodEaten],
    ['signal', c.signal.toFixed(2)], ['brain cost/tick', c.brainCost.toFixed(4)],
  ];
  $('org-traits').innerHTML = kv.map(([k, v]) => `<div><span>${k}</span><b>${v}</b></div>`).join('');
  $('brain-meta').textContent = `${c.genome.hiddenCount} hidden · ${c.genome.enabledCount} synapses`;
}

function updateTopSpecies() {
  const w = state.world;
  const top = [...w.species.alive].map((id) => w.species.get(id)).sort((a, b) => b.count - a.count).slice(0, 8);
  $('top-species').innerHTML = top.map((s) =>
    `<li data-id="${s.id}"><i style="color:hsl(${s.hue},80%,65%)">${s.name}</i> <span>${s.count} alive · diet ${meanDiet(s.id).toFixed(2)} · since t=${s.born}</span></li>`).join('');
}
function meanDiet(spId) {
  let n = 0, d = 0;
  for (const c of state.world.creatures) if (c.speciesId === spId) { n++; d += c.genome.traits.diet; }
  return n ? d / n : 0;
}

// ---------------------------------------------------------------- controls
function setRunning(r) {
  state.running = r;
  $('btn-play').textContent = r ? '❚❚ Pause' : '▶ Play';
}
$('btn-play').onclick = () => setRunning(!state.running);
document.querySelectorAll('#speed button').forEach((b) => {
  b.onclick = () => {
    document.querySelectorAll('#speed button').forEach((x) => x.classList.remove('on'));
    b.classList.add('on');
    state.speed = +b.dataset.speed;
    setRunning(true);
  };
});
$('btn-new').onclick = () => newWorld(+$('seed').value || Math.floor(Math.random() * 1e6));
$('btn-save').onclick = () => download(`primordia-seed${state.world.cfg.seed}-t${state.world.tick}.json`, JSON.stringify(state.world), 'application/json');
$('btn-csv').onclick = () => download(`primordia-seed${state.world.cfg.seed}-timeseries.csv`, state.world.stats.toCSV(), 'text/csv');
$('file-load').onchange = async (e) => {
  const f = e.target.files[0];
  if (!f) return;
  try {
    state.world = World.fromJSON(JSON.parse(await f.text()));
    attach();
  } catch (err) {
    alert('Could not load save: ' + err.message);
  }
  e.target.value = '';
};
$('btn-meteor').onclick = () => setMeteor(!state.meteorArmed);
function setMeteor(on) {
  state.meteorArmed = on;
  $('btn-meteor').classList.toggle('on', on);
  $('armed').classList.toggle('show', on);
}
$('btn-iceage').onclick = () => {
  state.iceAge = !state.iceAge;
  state.world.setDrought(state.iceAge ? 0.45 : 1);
  $('btn-iceage').classList.toggle('on', state.iceAge);
  renderer.fieldTick = -1e9;
};
$('btn-bloom').onclick = () => {
  const w = state.world;
  let n = 0;
  while (w.plants.length < w.cfg.maxPlants && n < 4000) { w.trySpawnPlant(); n++; }
  w.log('catastrophe', 'Algal bloom! Plant life surges across the fertile zones.');
};
$('btn-pick').onclick = () => {
  const cs = state.world.creatures;
  if (!cs.length) return;
  state.selected = cs.reduce((a, b) => (b.legacy > a.legacy ? b : a));
  $('ov-follow').checked = true;
};
$('top-species').onclick = (e) => {
  const li = e.target.closest('li');
  if (!li) return;
  const id = +li.dataset.id;
  state.highlightSpecies = state.highlightSpecies === id ? null : id;
  phylo.highlight = state.highlightSpecies;
  phylo.draw(state.world);
};
document.querySelectorAll('.tabs button').forEach((b) => {
  b.onclick = () => {
    document.querySelectorAll('.tabs button').forEach((x) => x.classList.toggle('on', x === b));
    document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('on', t.id === 'tab-' + b.dataset.tab));
    state.tab = b.dataset.tab;
    updatePanels(true);
  };
});

function download(name, text, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

// ---------------------------------------------------------------- camera & picking
const cv = $('world');
let drag = null;
cv.addEventListener('mousedown', (e) => { drag = { x: e.clientX, y: e.clientY, cx: renderer.cam.x, cy: renderer.cam.y, moved: false }; });
window.addEventListener('mousemove', (e) => {
  const r = cv.getBoundingClientRect();
  state.meteorHover = renderer.toWorld(e.clientX - r.left, e.clientY - r.top);
  if (!drag) return;
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
  if (Math.abs(dx) + Math.abs(dy) > 4) drag.moved = true;
  if (drag.moved) {
    renderer.cam.x = drag.cx - dx / renderer.cam.zoom;
    renderer.cam.y = drag.cy - dy / renderer.cam.zoom;
    $('ov-follow').checked = false;
  }
});
window.addEventListener('mouseup', (e) => {
  if (drag && !drag.moved && e.target === cv) {
    const r = cv.getBoundingClientRect();
    const p = renderer.toWorld(e.clientX - r.left, e.clientY - r.top);
    if (state.meteorArmed) {
      state.world.meteor(p.x, p.y);
      setMeteor(false);
    } else {
      state.selected = state.world.creatureAt(p.x, p.y, 14 / renderer.cam.zoom);
      if (state.selected && state.tab !== 'organism') document.querySelector('[data-tab="organism"]').click();
    }
    updatePanels(true);
  }
  drag = null;
});
cv.addEventListener('wheel', (e) => {
  e.preventDefault();
  const r = cv.getBoundingClientRect();
  renderer.zoomAt(e.clientX - r.left, e.clientY - r.top, e.deltaY < 0 ? 1.15 : 1 / 1.15);
}, { passive: false });
window.addEventListener('resize', () => { renderer.resize(); updatePanels(true); });
window.addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT') return;
  if (e.code === 'Space') { e.preventDefault(); setRunning(!state.running); }
  if (e.key === 'Escape') { setMeteor(false); state.selected = null; }
  if (e.key === 'f') $('ov-follow').checked = !$('ov-follow').checked;
  if (e.key === '0') renderer.fit(state.world);
});

newWorld(42);
requestAnimationFrame(loop);
window.primordia = state; // handy for console experiments
