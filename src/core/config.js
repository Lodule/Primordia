/**
 * All tunable parameters of the world. Ablation experiments are expressed
 * as overrides of this object (see tools/experiment.mjs).
 */
export const DEFAULT_CONFIG = {
  seed: 42,
  width: 2400,
  height: 1500,

  // population
  initialCreatures: 140,
  minCreatures: 30,
  maxCreatures: 550,

  // resources
  maxPlants: 1800,
  initialPlantFill: 0.7,
  plantSpawnAttempts: 6,
  plantEnergy: 24,
  meatDecay: 0.9975,
  oases: 5,

  // climate dynamics (non-stationary environment)
  climate: true,
  seasonLength: 2400,
  seasonAmplitude: 0.45,

  // ablation switches for the research questions
  sexual: true,
  memory: true,
  communication: true,
  predation: true,

  // metabolism (energy units per tick)
  baseMetabolism: 0.04,
  moveCost: 0.035,
  brainCostPerConn: 0.0008,
  brainCostPerNode: 0.0025,
  attackCost: 0.18,
  attackDamage: 0.3,
  corpseEnergy: 40,
  meatEfficiency: 2.2,
  reproduceEnergy: 120,
  maxEnergy: 240,
  maturityAge: 180,
  baseLifespan: 2600,

  // NEAT
  initialDensity: 0.16,
  speciationThreshold: 2.5,
  compat: { c1: 1.0, c2: 1.0, c3: 0.5, traits: 2.0 },
  mutation: {
    weight: 0.85,        // prob. that the weight block is mutated
    weightPerConn: 0.2,  // per-connection perturb prob.
    weightReset: 0.08,
    weightSigma: 0.4,
    addConn: 0.14,
    addNode: 0.045,
    toggle: 0.02,
    activation: 0.04,
    traitSigma: 0.07,
  },

  statsInterval: 25,
  maxSamples: 1600,
};

export function makeConfig(overrides = {}) {
  return {
    ...DEFAULT_CONFIG,
    ...overrides,
    compat: { ...DEFAULT_CONFIG.compat, ...(overrides.compat || {}) },
    mutation: { ...DEFAULT_CONFIG.mutation, ...(overrides.mutation || {}) },
  };
}
