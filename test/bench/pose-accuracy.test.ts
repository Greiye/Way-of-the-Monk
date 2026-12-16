// Pose-detection accuracy benchmark (see README "Pose accuracy benchmark").
// Fails when accuracy drops past the tolerance stored in bench/pose-baseline.json.
// POSE_BENCH_UPDATE=1 rewrites the baseline; POSE_BENCH_REPORT=<file> writes the markdown report.
import {
  compareToBaseline, DEFAULT_TOLERANCE, formatReport, recordedCases, runPoseBench, syntheticCorpus, toBaseline,
  type Baseline, type BenchResult, type RecordedClip,
} from '../../src/bench/poseBench';
import { appendSummary, env, listJson, readJson, writeText } from './io.mjs';

const BASELINE = 'bench/pose-baseline.json';
const FIXTURES = 'bench/fixtures';

describe('pose-detection accuracy benchmark', () => {
  let result: BenchResult;
  let baseline: Baseline | null;

  beforeAll(() => {
    const corpus = [...syntheticCorpus(), ...recordedCases(listJson(FIXTURES) as RecordedClip[])];
    result = runPoseBench(corpus);
    baseline = readJson(BASELINE) as Baseline | null;
  }, 120_000);

  it('scores every clip', () => {
    expect(result.cases).toBeGreaterThan(1000);
    expect(result.labels).toBeGreaterThan(1000);
    expect(result.calibrationFailures).toEqual([]);
  });

  it('stays within tolerance of the stored baseline', () => {
    if (env('POSE_BENCH_UPDATE')) {
      baseline = toBaseline(result, baseline?.tolerance ?? DEFAULT_TOLERANCE);
      writeText(BASELINE, JSON.stringify(baseline, null, 2) + '\n');
    }
    expect(baseline, `${BASELINE} is missing: run npm run bench:pose:update`).not.toBeNull();
    const cmp = compareToBaseline(result, baseline!);
    const report = formatReport(result, baseline, cmp);
    const out = env('POSE_BENCH_REPORT');
    if (out) writeText(out, report);
    appendSummary(report);
    expect(cmp.regressions, report).toEqual([]);
  });
});
