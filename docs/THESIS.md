# Thesis companion

**Working title:** *PRIMORDIA: Open-Ended Neuroevolution of Cognition, Communication and Ecological Niches under Metabolic Constraints*

This document maps the software onto a Master's thesis: what to claim, how to
test it, and how to structure the write-up.

---

## Abstract (draft)

Most applications of neuroevolution optimise an explicit fitness function. In
nature, by contrast, there is no objective: adaptation is the by-product of
differential survival in an ecosystem the organisms themselves co-create. This
thesis presents PRIMORDIA, a deterministic artificial-life platform in which
agents controlled by NEAT-evolved neural networks forage, hunt, signal, remember
and decide when to reproduce, in a toroidal world with a non-stationary
fertility landscape. Neural tissue carries a metabolic cost and mutation rates
are self-adaptive. Through controlled ablations over multiple seeds we study how
memory, communication, sexual recombination, environmental change and predation
affect biodiversity, trophic structure and the evolution of brain complexity.
We show that [*fill in from results/summary.md*].

---

## Research questions and hypotheses

| # | Question | Hypothesis | Ablation | Primary metric |
|---|---|---|---|---|
| RQ1 | Does cognitive complexity grow open-endedly when neurons cost energy? | Complexity rises then plateaus at a cost/benefit equilibrium | vary `brainCostPerConn` | `meanConns`, `meanHidden` |
| RQ2 | Is memory adaptive? | Memory improves foraging in a moving landscape | `no-memory` | population, `meanGeneration` |
| RQ3 | Does communication evolve meaning? | Signals become correlated with state (aggression, kinship) | `no-communication` | `signalVar`, mutual information signal↔state |
| RQ4 | Does sex help in a changing world? | Recombination speeds tracking of the optimum (Red Queen) | `asexual` | species, diet diversity |
| RQ5 | Does environmental change drive diversity? | Static climate → fewer species | `static-climate` | `species`, speciation rate |
| RQ6 | Are predators keystone species? | Predation increases prey diversity | `no-predation` | `species` |
| RQ7 | What happens to evolvability? | μ decreases in stable phases, increases after catastrophes | meteor / ice-age perturbations | `meanMutRate` |

---

## Proposed chapter structure

1. **Introduction** — open-endedness as a grand challenge of AI/ALife; contributions.
2. **Background** — genetic algorithms, NEAT, CPPNs, artificial life (Tierra, Avida, PolyWorld), measures of open-endedness (Bedau's activity statistics), speciation models.
3. **System design** — architecture (docs/architecture.svg), the agent model, sensors/actuators, energy economy, speciation & phylogeny, determinism and serialisation, performance (spatial hashing, network compilation).
4. **Implementation & verification** — test suite (acyclicity, gene alignment, bit-exact replay, save/resume equivalence, ecological invariants), profiling (ms/tick vs. population).
5. **Experimental methodology** — conditions, seeds, run length, burn-in removal (second-half time-averaging), Welch's t-test, effect sizes, threats to validity.
6. **Results** — one section per RQ, with Muller plots, phylogenies and time-series figures exported from the lab.
7. **Case studies** — narrated histories from the Chronicle: the first predator, an arms race, recovery after a meteor.
8. **Discussion & limitations** — 2-D abstraction, parameter sensitivity, the extinction guard as an external intervention.
9. **Conclusion & future work.**

---

## Running the evaluation

```powershell
npm run experiment -- --seeds 10 --ticks 40000
```

`results/summary.md` contains a ready-made table (mean ± sd, Welch t vs. baseline).
Every per-run time series is in `results/<condition>_seed<k>.csv` for plotting.

For a single condition, e.g. to tune RQ1:

```powershell
npm run experiment -- --conditions baseline --seeds 5 --ticks 30000
```

Add new conditions by extending `CONDITIONS` in `tools/experiment.mjs` with any
override of `src/core/config.js` (e.g. `{ brainCostPerConn: 0.002 }`).

---

## Pilot results (3 seeds × 20,000 ticks, seeds 1000–1002)

Full table: [`results/summary.md`](../results/summary.md). With only n = 3 the
variance is large, so treat these as *hypothesis generators* and re-run with
`--seeds 10 --ticks 40000` for the thesis. Effects already visible (|t| ≥ 3):

* **Predation is a keystone process.** Without predation, the population is about 1.8× larger (478 vs 266, t = 3.7) but generational turnover is much slower (max generation 28 vs 48, t = −3.4). Species richness also trends lower (6.7 vs 12.6, not yet significant). This fits RQ6.
* **A changing climate selects for bigger brains.** With a static climate, organisms evolve fewer synapses (33.4 vs 38.4, t = −3.0). This fits RQ1/RQ5.
* **Memory and communication are coupled.** Removing memory halves signal variance (0.24 vs 0.49, t = −4.2). Signalling seems to rely on internal state, which is a promising lead for RQ3.
* **Asexual populations are more violent.** Kills rise from 3954 to 5463 (t = 3.2), and the diet trends more carnivorous.

## Suggested extensions (to go from A to A+)

* **Evolutionary activity statistics** (Bedau & Packard) to quantify open-endedness formally.
* **Mutual information** between signal output and internal state to prove *semantic* communication.
* **Lesion studies**: zero out a hidden neuron of a living organism and measure behavioural change — interpretability of evolved brains.
* **Novelty-search immigrants** instead of random immigrants for the extinction guard.
* **WebGPU / WASM** port of the brain evaluator for 10× populations.
* **Multi-island model** with migration between worlds running in separate workers.

---

## Threats to validity

* Results depend on parameters; report a sensitivity analysis for key ones (`speciationThreshold`, `brainCostPerConn`, `plantSpawnAttempts`).
* The species concept is threshold-based, so absolute species counts are relative; compare conditions, not absolute numbers.
* The extinction guard injects genomes from the hall of fame; report how often it fires (`abiogenesis` total).
