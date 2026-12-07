import { Network } from '../neat/network.js';

export const INPUT_LABELS = [
  'plant ◀◀', 'plant ◀', 'plant ●', 'plant ▶', 'plant ▶▶',
  'meat ◀◀', 'meat ◀', 'meat ●', 'meat ▶', 'meat ▶▶',
  'agent ◀◀', 'agent ◀', 'agent ●', 'agent ▶', 'agent ▶▶',
  'kin?', 'size ratio', 'their signal', 'energy', 'health', 'speed', 'age',
  'fertility', 'season', 'pain', 'memory A', 'memory B',
];
export const OUTPUT_LABELS = ['turn', 'thrust', 'attack', 'reproduce', 'signal', 'memory A', 'memory B'];
export const N_IN = INPUT_LABELS.length;
export const N_OUT = OUTPUT_LABELS.length;
export const SECTORS = 5;

export class Creature {
  constructor({ id, genome, x, y, angle, energy, speciesId, generation, parentId = null, born = 0 }) {
    this.id = id;
    this.genome = genome;
    this.brain = new Network(genome);
    this.x = x; this.y = y; this.angle = angle;
    this.speed = 0;
    this.energy = energy;
    const t = genome.traits;
    this.size = t.size;
    this.radius = 5 + 4 * t.size;
    this.maxHealth = t.size;
    this.health = this.maxHealth;
    this.age = 0;
    this.born = born;
    this.generation = generation;
    this.speciesId = speciesId;
    this.parentId = parentId;
    this.children = 0;
    this.kills = 0;
    this.foodEaten = 0;
    this.memory = [0, 0];
    this.signal = 0;
    this.pain = 0;
    this.attacking = 0;
    this.cooldown = 0;
    this.dead = false;
    this.inputs = new Float64Array(N_IN);
    this.outputs = new Float64Array(N_OUT);
    this.brainCost = 0;
  }

  /** Darwinian score used only for the hall of fame (re-seeding), never as a selection objective. */
  get legacy() { return this.children * 10 + this.age / 200 + this.kills * 2; }

  toJSON() {
    const { brain, inputs, outputs, genome, nearest, ...rest } = this;
    return { ...rest, genome: genome.toJSON() };
  }
}
