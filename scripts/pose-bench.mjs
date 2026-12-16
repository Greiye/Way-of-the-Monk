// Runs the pose accuracy benchmark and writes bench/report.md.
//   node scripts/pose-bench.mjs           compare against bench/pose-baseline.json
//   node scripts/pose-bench.mjs --update  rewrite the baseline from this run
import { spawnSync } from 'node:child_process';

const update = process.argv.includes('--update');
const env = { ...process.env, POSE_BENCH_REPORT: process.env.POSE_BENCH_REPORT ?? 'bench/report.md' };
if (update) env.POSE_BENCH_UPDATE = '1';
const r = spawnSync('npx', ['vitest', 'run', 'test/bench/pose-accuracy.test.ts'], { stdio: 'inherit', env, shell: process.platform === 'win32' });
if (r.status === 0) console.log(`\nReport: ${env.POSE_BENCH_REPORT}${update ? '\nBaseline updated: bench/pose-baseline.json' : ''}`);
process.exit(r.status ?? 1);
