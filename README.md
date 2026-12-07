# ◉ PRIMORDIA
[![CI](https://github.com/Lodule/primordia/actions/workflows/ci.yml/badge.svg)](https://github.com/Lodule/primordia/actions/workflows/ci.yml) [![Pages](https://github.com/Lodule/primordia/actions/workflows/pages.yml/badge.svg)](https://lodule.github.io/primordia/)

**▶ Live demo: https://lodule.github.io/primordia/**

### An open-ended artificial-life laboratory: neuroevolution, emergent speciation, predator–prey ecology and emergent communication

PRIMORDIA is a complete, zero-dependency research system in which a population of
neural organisms evolves **without any fitness function**. Each organism carries a
NEAT genome that grows its own brain topology; it must perceive, forage, hunt,
signal, remember and decide *when* to reproduce in a toroidal world whose
fertility landscape drifts with seasons and climate. Everything else —
herbivores, carnivores, arms races, adaptive radiations, mass extinctions,
signalling conventions — has to **emerge**.

The system ships with a real-time visual observatory (live brain dissection,
Muller plots, an automatically built tree of life, a narrated chronicle), a
deterministic save/restore engine, a parallel headless experiment runner with
statistics, and a test suite.

![layers](docs/architecture.svg)

---

## Why this is a strong Master's project

| Area of CS | Where it appears |
|---|---|
| **Evolutionary computation** | Full NEAT implementation: historical markings, structural mutation, speciation, crossover between different topologies (Stanley & Miikkulainen 2002) |
| **Neural networks** | Variable-topology DAGs compiled to a flat topological evaluation program; heterogeneous CPPN-style activations; recurrent memory through feedback channels |
| **Artificial life / complex systems** | Open-ended evolution, no explicit objective, emergent trophic levels, Red-Queen dynamics, non-stationary environment |
| **Algorithms & data structures** | Toroidal spatial hashing (O(n) neighbourhood queries), Kahn's algorithm, cycle detection, sorted gene alignment in O(n) |
| **Software engineering** | Simulation core fully decoupled from the UI (runs in browser *and* Node workers), deterministic PRNG, serialisation with bit-exact resume, unit + property tests |
| **Scientific method** | Ablation conditions, multi-seed parallel experiments, time-averaged metrics, Welch's t-tests, CSV export |
| **Visualisation / HCI** | Live network visualisation, Muller plots, phylogenetic dendrogram, interactive interventions |

### Novel/creative elements
* **Meta-evolution** — each genome carries its own mutation rate μ, which itself mutates (self-adaptation). Watch whether evolution "learns how to evolve".
* **Metabolic cost of cognition** — every synapse and neuron costs energy each tick, so intelligence is only kept if it pays for itself.
* **Kleiber's law** — basal metabolism scales with body mass^0.75, giving realistic trade-offs for body size.
* **Emergent communication** — organisms emit a continuous signal visible to neighbours. Nothing tells them what it means.
* **Evolving taxonomy** — species receive generated binomial Latin names, genera are inherited along lineages, and a *Chronicle* narrates the history of life.
* **"God mode" interventions** — meteor strikes, ice ages and blooms let you run perturbation experiments (resilience, recovery, adaptive radiation after mass extinction).

---

## Quick start

Requires only **Node.js ≥ 20**. No `npm install` needed.

```powershell
npm start
```
Open <http://localhost:5173>.

```powershell
npm test
```

```powershell
npm run experiment -- --seeds 5 --ticks 30000
```

### Controls
| Action | How |
|---|---|
| Pause / play | `Space` or the button |
| Speed | 1× … MAX (time-budgeted so the UI never freezes) |
| Inspect an organism | Click it — its brain lights up live in the *Organism* tab |
| Follow it | `F` or the *follow* checkbox |
| Pan / zoom | Drag / mouse wheel, `0` to reset |
| Meteor | Arm ☄, then click the world |
| Ice age / bloom | Toggle buttons |
| Save / load | Exact snapshot as JSON (resumes bit-for-bit) |
| Export data | *Ecology → Export time series (CSV)* |

---

## How the world works

```
           ┌────────── perceive (27 inputs) ──────────┐
           │ 5-sector vision × {plant, meat, agent}   │
           │ kin?, size ratio, neighbour's signal     │
           │ energy, health, speed, age, fertility,   │
           │ season, pain, memory A/B (fed back)      │
           └───────────────────┬──────────────────────┘
                               ▼
                  NEAT network (evolved topology)
                               ▼
           ┌──────────── act (7 outputs) ─────────────┐
           │ turn, thrust, attack, reproduce,          │
           │ signal, memory A, memory B                │
           └───────────────────────────────────────────┘
```

* **Energy economy.** Plants grow where fertility is high; fertility comes from drifting Gaussian oases × a seasonal cycle. Corpses become carrion.
* **Diet trait** `d ∈ [0,1]` sets plant efficiency `1−d` and meat efficiency `d`, plus attack strength — a continuous axis along which herbivores, omnivores and carnivores can diverge.
* **Reproduction is a decision.** The *reproduce* output only works when mature and well-fed; the parent invests half its energy. If a conspecific is nearby, sexual crossover is used.
* **Speciation.** A newborn is compared to its parent species' founder; past the compatibility threshold δ it founds a daughter species. Those parent pointers form the phylogeny.
* **Extinction guard.** If population drops below a floor, the world is re-seeded from a hall of fame of the most prolific genomes (and some random immigrants).

---

## Architecture

```
src/
  core/      rng.js (seeded, serialisable) · spatial.js (toroidal hash) · config.js · math.js
  neat/      genome.js (mutation, crossover, distance) · network.js (phenotype compiler) · innovation.js
  sim/       world.js (ecology engine) · creature.js · species.js (phylogeny) · environment.js · stats.js
  ui/        app.js · renderer.js · brainview.js · charts.js (Muller plot) · phylogeny.js
tools/       experiment.mjs  — parallel ablation runner (worker_threads) + statistics
tests/       neat.test.mjs, world.test.mjs  — 13 invariants incl. determinism & save/resume
docs/        THESIS.md — thesis structure, research questions, methodology
```

The `sim/` and `neat/` layers never touch the DOM, so the same code runs in the
browser and in headless Node workers. This makes every visual observation
reproducible as a batch experiment.

---

## Research questions it can answer

1. **RQ1 – Cost of cognition.** Does brain complexity grow without bound, or settle where marginal benefit equals metabolic cost? *(track `meanConns`, `meanHidden`)*
2. **RQ2 – Memory.** Does recurrent memory change foraging success and diversity? *(`--conditions baseline,no-memory`)*
3. **RQ3 – Communication.** Do signals carry information? Compare against `no-communication`, and correlate signal with state (e.g. attacking, kin).
4. **RQ4 – Sex.** Does crossover speed up adaptation in a non-stationary world? *(`asexual`)*
5. **RQ5 – Environmental change as a driver of diversity.** *(`static-climate`)*
6. **RQ6 – Predation and biodiversity.** *(`no-predation`)* — the classic keystone-predator hypothesis.
7. **RQ7 – Self-adaptive mutation.** Does μ evolve downward (stability) or upward (evolvability) under climate change?

See [docs/THESIS.md](docs/THESIS.md) for a full thesis outline, hypotheses and evaluation plan.

## References
* Stanley, K. O. & Miikkulainen, R. (2002). *Evolving Neural Networks through Augmenting Topologies.* Evolutionary Computation 10(2).
* Ray, T. S. (1991). *An approach to the synthesis of life* (Tierra).
* Yaeger, L. (1994). *Computational genetics, physiology, metabolism, neural systems, learning, vision and behavior* (PolyWorld).
* Bedau, M. A. et al. (2000). *Open problems in artificial life.* Artificial Life 6(4).
* Stanley, K. O. (2007). *Compositional pattern producing networks.*
* Kleiber, M. (1932). *Body size and metabolism.*
* Lenski, R. E. et al. (2003). *The evolutionary origin of complex features* (Avida).

MIT License.
