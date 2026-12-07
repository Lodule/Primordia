#!/usr/bin/env node
/**
 * Headless, parallel experiment runner for controlled ablation studies.
 *
 *   node tools/experiment.mjs --conditions baseline,no-memory --seeds 5 --ticks 30000
 *
 * Each (condition, seed) pair runs in its own worker thread. Outputs:
 *   results/<condition>_seed<k>.csv   full time series
 *   results/summary.csv               one row per run (end-of-run + time-averaged metrics)
 *   results/summary.md                mean ± sd per condition, Welch t-test vs. baseline
 */
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { mkdirSync, writeFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { fileURLToPath } from 'node:url';

export const CONDITIONS = {
  baseline: {},
  'no-memory': { memory: false },
  'no-communication': { communication: false },
  'asexual': { sexual: false },
  'static-climate': { climate: false },
  'no-predation': { predation: false },
};

const METRICS = ['population', 'species', 'carnivores', 'meanDiet', 'meanConns', 'meanHidden', 'meanMutRate', 'maxGeneration', 'signalVar', 'speciations', 'extinctions', 'kills'];

function runOne({ condition, seed, ticks, url }) {
  return import(url).then(({ World }) => {
    const w = new World({ ...CONDITIONS[condition], seed });
    const t0 = Date.now();
    for (let i = 0; i < ticks; i++) w.step();
    const s = w.stats.samples;
    const tail = s.slice(Math.floor(s.length / 2)); // time-average over the second half (post-transient)
    const avg = (k) => tail.reduce((a, r) => a + r[k], 0) / tail.length;
    const last = s[s.length - 1];
    const row = { condition, seed, ticks, seconds: (Date.now() - t0) / 1000 };
    for (const m of METRICS) { row['final_' + m] = last[m]; row['avg_' + m] = avg(m); }
    return { row, csv: w.stats.toCSV() };
  });
}

if (!isMainThread) {
  runOne(workerData).then((r) => parentPort.postMessage(r));
} else {
  const args = Object.fromEntries(process.argv.slice(2).reduce((acc, a, i, arr) => {
    if (a.startsWith('--')) acc.push([a.slice(2), arr[i + 1]]);
    return acc;
  }, []));
  const conditions = (args.conditions || Object.keys(CONDITIONS).join(',')).split(',');
  const seeds = +(args.seeds || 3);
  const ticks = +(args.ticks || 20000);
  const out = args.out || 'results';
  const parallel = +(args.parallel || Math.max(1, cpus().length - 1));
  for (const c of conditions) if (!CONDITIONS[c]) { console.error(`Unknown condition "${c}". Options: ${Object.keys(CONDITIONS).join(', ')}`); process.exit(1); }
  mkdirSync(out, { recursive: true });

  const url = new URL('../src/sim/world.js', import.meta.url).href;
  const jobs = [];
  for (const condition of conditions) for (let k = 0; k < seeds; k++) jobs.push({ condition, seed: 1000 + k, ticks, url });
  console.log(`PRIMORDIA experiment: ${jobs.length} runs (${conditions.join(', ')}) × ${ticks} ticks on ${parallel} threads`);

  const rows = [];
  let next = 0, done = 0;
  await new Promise((resolve) => {
    const launch = () => {
      if (next >= jobs.length) return;
      const job = jobs[next++];
      const w = new Worker(fileURLToPath(import.meta.url), { workerData: job });
      w.once('message', ({ row, csv }) => {
        writeFileSync(`${out}/${job.condition}_seed${job.seed}.csv`, csv);
        rows.push(row);
        done++;
        console.log(`  [${done}/${jobs.length}] ${job.condition} seed=${job.seed}  species=${row.avg_species.toFixed(1)}  synapses=${row.avg_meanConns.toFixed(1)}  ${row.seconds.toFixed(1)}s`);
        w.terminate();
        if (done === jobs.length) resolve(); else launch();
      });
      w.once('error', (e) => { console.error(e); process.exit(1); });
    };
    for (let i = 0; i < Math.min(parallel, jobs.length); i++) launch();
  });

  rows.sort((a, b) => a.condition.localeCompare(b.condition) || a.seed - b.seed);
  const cols = Object.keys(rows[0]);
  writeFileSync(`${out}/summary.csv`, [cols.join(','), ...rows.map((r) => cols.map((c) => r[c]).join(','))].join('\n'));

  // ---- statistics: mean ± sd and Welch's t vs. baseline
  const mean = (a) => a.reduce((s, x) => s + x, 0) / a.length;
  const sd = (a) => { const m = mean(a); return Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / Math.max(1, a.length - 1)); };
  const welch = (a, b) => {
    const va = sd(a) ** 2 / a.length, vb = sd(b) ** 2 / b.length;
    return (mean(a) - mean(b)) / Math.sqrt(va + vb || 1e-12);
  };
  const keys = METRICS.map((m) => 'avg_' + m);
  const by = (c) => rows.filter((r) => r.condition === c);
  let md = `# PRIMORDIA ablation results\n\n${seeds} seeds × ${ticks} ticks per condition. Values are time-averages over the second half of each run (mean ± sd across seeds). ` +
    `*t* = Welch's t statistic against \`baseline\` (|t| > ~2.3 ≈ p < .05 for small n).\n\n`;
  md += `| metric | ${conditions.join(' | ')} |\n|---|${conditions.map(() => '---').join('|')}|\n`;
  for (const k of keys) {
    md += `| ${k.replace('avg_', '')} |`;
    for (const c of conditions) {
      const v = by(c).map((r) => r[k]);
      let cell = `${mean(v).toFixed(2)} ± ${sd(v).toFixed(2)}`;
      if (c !== 'baseline' && conditions.includes('baseline') && v.length > 1) cell += ` (t=${welch(v, by('baseline').map((r) => r[k])).toFixed(1)})`;
      md += ` ${cell} |`;
    }
    md += '\n';
  }
  writeFileSync(`${out}/summary.md`, md);
  console.log(`\nWrote ${out}/summary.csv and ${out}/summary.md\n`);
  console.log(md);
}
