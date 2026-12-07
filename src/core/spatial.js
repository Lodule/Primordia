import { wrap } from './math.js';

/**
 * Uniform-grid spatial hash on a torus. Rebuilt every tick: O(n) insert,
 * O(k) neighbourhood queries — turns the naive O(n²) sensing problem into
 * roughly linear time in population size.
 */
export class SpatialHash {
  constructor(width, height, cell) {
    this.cell = cell;
    this.cols = Math.ceil(width / cell);
    this.rows = Math.ceil(height / cell);
    this.width = width;
    this.height = height;
    this.buckets = Array.from({ length: this.cols * this.rows }, () => []);
  }
  clear() {
    for (let i = 0; i < this.buckets.length; i++) this.buckets[i].length = 0;
  }
  insert(o) {
    const cx = Math.floor(wrap(o.x, this.width) / this.cell) % this.cols;
    const cy = Math.floor(wrap(o.y, this.height) / this.cell) % this.rows;
    this.buckets[cy * this.cols + cx].push(o);
  }
  /** Calls fn(obj) for every object in cells overlapping the radius (caller filters exact distance). */
  query(x, y, r, fn) {
    const c = this.cell;
    const x0 = Math.floor((x - r) / c), x1 = Math.floor((x + r) / c);
    const y0 = Math.floor((y - r) / c), y1 = Math.floor((y + r) / c);
    const nx = Math.min(x1 - x0 + 1, this.cols), ny = Math.min(y1 - y0 + 1, this.rows);
    for (let j = 0; j < ny; j++) {
      const ry = (((y0 + j) % this.rows) + this.rows) % this.rows;
      for (let i = 0; i < nx; i++) {
        const rx = (((x0 + i) % this.cols) + this.cols) % this.cols;
        const b = this.buckets[ry * this.cols + rx];
        for (let k = 0; k < b.length; k++) fn(b[k]);
      }
    }
  }
}
