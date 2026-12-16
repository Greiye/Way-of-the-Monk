// Pose-detection accuracy benchmark: runs the game's strike segmenter + classifier headlessly
// over labeled pose clips and scores what it reports. Pure (no DOM, no file system) so it runs
// under vitest in CI; test/bench/pose-accuracy.test.ts wires it to the baseline file.
import { calibrate } from '../camera/calibrate';
import type { BodyMode } from '../camera/config';
import type { MoveId, Side } from '../form/types';
import { L, type Calibration, type PoseFrame, type Stance, type ViewId } from '../pose/types';
import { SIM_FRAME, strikePeakSeconds, synth, type SynthSeq } from '../sim/synth';
import { classifyStrike } from '../strikes/classify';
import { StrikeSegmenter } from '../strikes/segmenter';

export const BENCH_MOVES: MoveId[] = ['jab', 'cross', 'hook', 'uppercut', 'roundhouse', 'teep', 'slip'];
const KICKS: MoveId[] = ['roundhouse', 'teep'];
const VIEWS: ViewId[] = ['front', 'side', '45'];
const STANCES: Stance[] = ['orthodox', 'southpaw'];
const LEGS = [L.lKnee, L.rKnee, L.lAnkle, L.rAnkle, L.lHeel, L.rHeel, L.lFoot, L.rFoot];
/** Recorded clips: a reported strike matches a label when its peak is this close (ms). */
const RECORDED_MATCH_MS = 500;

/** Capture conditions every synthetic clip is replayed under. */
export type Condition = {
  id: string; label: string;
  /** Landmark jitter, as a fraction of torso length. */
  noise?: number;
  fps?: number;
  /** Motion duration multiplier (1.3 = 30% slower than the reference strike). */
  speed?: number;
  /** Camera yaw away from the intended placement, degrees. */
  yaw?: number;
  /** Player size in the image relative to the reference distance. */
  scale?: number;
  /** Landmarks whose tracking flickers (visibility wanders, positions jump). */
  flicker?: number[];
  body?: BodyMode;
};

export const CONDITIONS: Condition[] = [
  { id: 'clean', label: 'Clean, 30 fps' },
  { id: 'jitter-1', label: 'Jitter ±1% torso', noise: 0.01 },
  { id: 'jitter-3', label: 'Jitter ±3% torso', noise: 0.03 },
  { id: 'fps-15', label: '15 fps camera', fps: 15 },
  { id: 'fps-60', label: '60 fps camera', fps: 60 },
  { id: 'slow', label: 'Slow strikes (1.3x)', speed: 1.3 },
  { id: 'fast', label: 'Fast strikes (0.8x)', speed: 0.8 },
  { id: 'yaw-12', label: 'Camera yawed 12°', yaw: 12 },
  { id: 'far', label: 'Player far (0.6x size)', scale: 0.6 },
  { id: 'leg-flicker', label: 'Flickering leg tracking', flicker: LEGS },
  { id: 'upper-body', label: 'Upper-body framing', body: 'upper' },
];

type ClipSpec = { seq: SynthSeq; move: MoveId | null; side?: Side };
/** Strike side is relative to stance, so the same labels hold for southpaw. */
const STRIKES: ClipSpec[] = [
  { seq: 'jab', move: 'jab', side: 'lead' }, { seq: 'cross', move: 'cross', side: 'rear' },
  { seq: 'hook', move: 'hook', side: 'lead' }, { seq: 'uppercut', move: 'uppercut', side: 'rear' },
  { seq: 'roundhouse', move: 'roundhouse', side: 'rear' }, { seq: 'teep', move: 'teep', side: 'lead' },
  { seq: 'slip', move: 'slip', side: 'lead' },
  // flawed technique is still the same move: form checks judge it, the classifier must not miss it
  { seq: 'guard-drop-jab', move: 'jab', side: 'lead' },
  { seq: 'lean-back-roundhouse', move: 'roundhouse', side: 'rear' },
  { seq: 'no-pivot-roundhouse', move: 'roundhouse', side: 'rear' },
  { seq: 'lift-teep', move: 'teep', side: 'lead' },
];
/** Movement that must not be reported as a strike. */
const NEGATIVES: ClipSpec[] = [
  { seq: 'stance', move: null }, { seq: 'walk', move: null }, { seq: 'jog', move: null }, { seq: 'arm-pump', move: null },
];
const COMBOS: SynthSeq[][] = [
  ['jab', 'cross'], ['jab', 'cross', 'hook'], ['teep', 'cross', 'roundhouse'], ['slip', 'cross', 'hook', 'uppercut'],
];

export type Label = { move: MoveId; side: Side; tPeak: number; span: [number, number] };
export type BenchCase = {
  id: string; condition: string; view: ViewId; stance: Stance;
  /** Still stance the game calibrates from. */
  calibration: PoseFrame[];
  body: BodyMode;
  frames: PoseFrame[];
  labels: Label[];
};

// ---------- synthetic corpus ----------

const CX = SIM_FRAME.w / 2, CY = SIM_FRAME.h / 2;

function transform(f: PoseFrame, c: Condition): PoseFrame {
  const yaw = c.yaw ?? 0, s = c.scale ?? 1;
  if (!yaw && s === 1) return f;
  const a = (yaw * Math.PI) / 180, cos = Math.cos(a), sin = Math.sin(a);
  const lm = f.lm.map((q) => {
    const x = q.x - CX;
    return { x: CX + (x * cos + q.z * sin) * s, y: CY + (q.y - CY) * s, z: (-x * sin + q.z * cos) * s };
  });
  return { ...f, lm };
}

/** One synthetic clip at real time `t0`, resampled to the condition's frame rate and speed. */
function clip(seq: SynthSeq, view: ViewId, stance: Stance, c: Condition, t0: number, withFlicker = true): PoseFrame[] {
  const fps = c.fps ?? 30, speed = c.speed ?? 1;
  const raw = synth(seq, {
    view, stance, fps: fps * speed, noise: c.noise, upperOnly: c.body === 'upper',
    ...(withFlicker && c.flicker ? { flicker: c.flicker } : {}),
  });
  return raw.map((f, i) => transform({ ...f, t: t0 + (i * 1000) / fps }, c));
}

function labelsFor(spec: ClipSpec, frames: PoseFrame[], c: Condition): Label[] {
  const peak = strikePeakSeconds(spec.seq);
  if (!spec.move || peak === null) return [];
  const t0 = frames[0].t, t1 = frames[frames.length - 1].t;
  return [{ move: spec.move, side: spec.side!, tPeak: t0 + peak * 1000 * (c.speed ?? 1), span: [t0, t1] }];
}

const specOf = (seq: SynthSeq): ClipSpec => STRIKES.find((s) => s.seq === seq)!;

/** Every clip × view × stance × condition, deterministic. */
export function syntheticCorpus(): BenchCase[] {
  const out: BenchCase[] = [];
  for (const c of CONDITIONS) {
    const body: BodyMode = c.body ?? 'full';
    const usable = (m: MoveId | null) => !m || body === 'full' || !KICKS.includes(m);
    for (const view of VIEWS) for (const stance of STANCES) {
      // the player calibrates in the same camera setup, before tracking trouble starts
      const calibration = clip('stance', view, stance, c, 0, false);
      const fps = c.fps ?? 30, start = 1000 + 1000 / fps;
      const base = { condition: c.id, view, stance, calibration, body };
      for (const spec of [...STRIKES, ...NEGATIVES]) {
        if (!usable(spec.move)) continue;
        const frames = clip(spec.seq, view, stance, c, start);
        out.push({ ...base, id: `${c.id}/${view}/${stance}/${spec.seq}`, frames, labels: labelsFor(spec, frames, c) });
      }
      for (const combo of COMBOS) {
        if (!combo.every((s) => usable(specOf(s).move))) continue;
        const frames: PoseFrame[] = [], labels: Label[] = [];
        let t = start;
        for (const seq of combo) {
          const part = clip(seq, view, stance, c, t);
          frames.push(...part); labels.push(...labelsFor(specOf(seq), part, c));
          t = part[part.length - 1].t + 1000 / fps;
        }
        out.push({ ...base, id: `${c.id}/${view}/${stance}/combo:${combo.join('+')}`, frames, labels });
      }
    }
  }
  return out;
}

// ---------- recorded clips ----------

/**
 * A recorded keypoint clip (bench/fixtures/*.json). Landmarks are MediaPipe pose landmarks in
 * image pixels, as the game's SkeletonRecorder stores them. Labels give each strike's peak time.
 */
export type RecordedClip = {
  name: string; view: ViewId; stance: Stance; body?: BodyMode;
  calibration: PoseFrame[]; frames: PoseFrame[];
  labels: { move: MoveId; side: Side; tPeak: number }[];
};

export function recordedCases(clips: RecordedClip[]): BenchCase[] {
  return clips.map((r) => ({
    id: `recorded/${r.name}`, condition: 'recorded', view: r.view, stance: r.stance, body: r.body ?? 'full',
    calibration: r.calibration, frames: r.frames,
    labels: r.labels.map((l) => ({ ...l, span: [l.tPeak - RECORDED_MATCH_MS, l.tPeak + RECORDED_MATCH_MS] as [number, number] })),
  }));
}

// ---------- running and scoring ----------

export type Prediction = { move: MoveId | null; side?: Side; t0: number; tPeak: number; t1: number };
export type MoveStats = { labels: number; tp: number; fp: number; fn: number; precision: number; recall: number; f1: number };
export type GroupStats = { labels: number; correct: number; recall: number; falseAlarms: number };
export type Dist = { p50: number; p95: number; max: number };

export type BenchResult = {
  cases: number; labels: number; frames: number;
  moves: Record<MoveId, MoveStats>;
  /** Correct move on labeled strikes. */
  accuracy: number;
  macroF1: number;
  /** Correct lead/rear side among strikes whose move was right. */
  sideAccuracy: number;
  /** Strikes reported where none happened (negatives, between strikes, or a second report of one strike). */
  falseAlarms: number;
  calibrationFailures: string[];
  conditions: Record<string, GroupStats>;
  views: Record<string, GroupStats>;
  /** label move → reported move (or "missed") → count */
  confusion: Record<string, Record<string, number>>;
  latency: {
    /** From the strike's peak to the game reporting it (game time, deterministic). */
    detectionMs: Dist;
    /** Wall-clock cost of one frame through segmenter + classifier (machine-dependent, not gated). */
    computeUsPerFrame: Dist & { mean: number };
  };
  failures: string[];
};

const r4 = (x: number) => Math.round(x * 1e4) / 1e4;
function dist(xs: number[]): Dist {
  if (!xs.length) return { p50: 0, p95: 0, max: 0 };
  const s = [...xs].sort((a, b) => a - b), at = (q: number) => s[Math.min(s.length - 1, Math.floor(q * s.length))];
  return { p50: r4(at(0.5)), p95: r4(at(0.95)), max: r4(s[s.length - 1]) };
}

export type CaseRun = { predictions: Prediction[]; computeMs: number[]; calibrationError?: string };

/** Calibrates, then feeds 1 s of the clip's first pose and the clip through the game's segmenter + classifier. */
export function runCase(c: BenchCase, now: () => number = () => performance.now()): CaseRun {
  let cal: Calibration;
  try { cal = calibrate(c.calibration, c.view, c.body); } catch (e) {
    return { predictions: [], computeMs: [], calibrationError: (e as Error).message };
  }
  const seg = new StrikeSegmenter(cal);
  const first = c.frames[0], step = c.frames.length > 1 ? c.frames[1].t - first.t : 1000 / 30;
  const pre: PoseFrame[] = [];
  for (let t = first.t - step; t > first.t - 1000 - step / 2; t -= step) pre.unshift({ ...first, t });
  const predictions: Prediction[] = [], computeMs: number[] = [];
  for (const f of [...pre, ...c.frames]) {
    const a = now();
    const w = seg.push(f);
    const k = w ? classifyStrike(w, cal) : null;
    computeMs.push(now() - a);
    if (w) predictions.push({ move: k?.move ?? null, side: k?.side, t0: w.t0, tPeak: w.tPeak, t1: w.t1 });
  }
  return { predictions, computeMs };
}

function labelFor(p: Prediction, labels: Label[]): number {
  const inside = labels.findIndex((l) => p.tPeak >= l.span[0] && p.tPeak <= l.span[1]);
  if (inside >= 0) return inside;
  let best = -1, bestOverlap = 0;
  labels.forEach((l, i) => {
    const o = Math.min(p.t1, l.span[1]) - Math.max(p.t0, l.span[0]);
    if (o > bestOverlap) { bestOverlap = o; best = i; }
  });
  return best;
}

export function runPoseBench(corpus: BenchCase[], now?: () => number): BenchResult {
  const tp: Record<string, number> = {}, fp: Record<string, number> = {}, fn: Record<string, number> = {}, n: Record<string, number> = {};
  BENCH_MOVES.forEach((m) => { tp[m] = fp[m] = fn[m] = n[m] = 0; });
  const confusion: Record<string, Record<string, number>> = {};
  const bump = (m: MoveId, got: string) => { (confusion[m] ??= {})[got] = (confusion[m][got] ?? 0) + 1; };
  const group = (): GroupStats => ({ labels: 0, correct: 0, recall: 0, falseAlarms: 0 });
  const conditions: Record<string, GroupStats> = {}, views: Record<string, GroupStats> = {};
  const detection: number[] = [], compute: number[] = [], failures: string[] = [], calibrationFailures: string[] = [];
  let labels = 0, frames = 0, correct = 0, sideOk = 0, falseAlarms = 0;

  for (const c of corpus) {
    const run = runCase(c, now);
    frames += c.frames.length; labels += c.labels.length;
    compute.push(...run.computeMs);
    const groups = [(conditions[c.condition] ??= group()), (views[c.view] ??= group())];
    groups.forEach((g) => (g.labels += c.labels.length));
    if (run.calibrationError) calibrationFailures.push(`${c.id}: ${run.calibrationError}`);

    const matched: (Prediction | null)[] = c.labels.map(() => null);
    const alarm = (p: Prediction, why: string) => {
      falseAlarms++; groups.forEach((g) => g.falseAlarms++);
      if (p.move) fp[p.move]++;
      failures.push(`${c.id}: ${why} ${p.move ?? 'unclassified'} at ${Math.round(p.tPeak)} ms`);
    };
    for (const p of run.predictions) {
      const i = labelFor(p, c.labels);
      if (i < 0) { if (p.move) alarm(p, 'false alarm'); continue; }
      if (matched[i]) { if (p.move) alarm(p, 'duplicate'); continue; }
      matched[i] = p;
    }
    c.labels.forEach((l, i) => {
      const p = matched[i];
      n[l.move]++;
      if (p?.move === l.move) {
        tp[l.move]++; correct++; bump(l.move, l.move); groups.forEach((g) => g.correct++);
        if (p.side === l.side) sideOk++;
        else failures.push(`${c.id}: ${l.move} side ${p.side}, expected ${l.side}`);
        detection.push(p.t1 - l.tPeak);
        return;
      }
      fn[l.move]++;
      if (p?.move) { fp[p.move]++; bump(l.move, p.move); failures.push(`${c.id}: ${l.move} read as ${p.move}`); } else {
        bump(l.move, 'missed');
        failures.push(`${c.id}: ${l.move} ${p ? 'segmented but unclassified' : 'missed'}${run.calibrationError ? ' (calibration failed)' : ''}`);
      }
    });
  }

  const moves = {} as Record<MoveId, MoveStats>;
  for (const m of BENCH_MOVES) {
    const precision = tp[m] + fp[m] === 0 ? 1 : tp[m] / (tp[m] + fp[m]);
    const recall = n[m] === 0 ? 1 : tp[m] / n[m];
    const f1 = precision + recall === 0 ? 0 : (2 * precision * recall) / (precision + recall);
    moves[m] = { labels: n[m], tp: tp[m], fp: fp[m], fn: fn[m], precision: r4(precision), recall: r4(recall), f1: r4(f1) };
  }
  for (const g of [...Object.values(conditions), ...Object.values(views)]) g.recall = r4(g.labels ? g.correct / g.labels : 1);
  const us = compute.map((x) => x * 1000);
  return {
    cases: corpus.length, labels, frames, moves,
    accuracy: r4(labels ? correct / labels : 1),
    macroF1: r4(BENCH_MOVES.reduce((s, m) => s + moves[m].f1, 0) / BENCH_MOVES.length),
    sideAccuracy: r4(correct ? sideOk / correct : 1),
    falseAlarms, calibrationFailures, conditions, views, confusion,
    latency: {
      detectionMs: dist(detection),
      computeUsPerFrame: { ...dist(us), mean: r4(us.length ? us.reduce((a, b) => a + b, 0) / us.length : 0) },
    },
    failures,
  };
}

// ---------- baseline ----------

export type Tolerance = {
  /** Allowed absolute drop of any precision / recall / accuracy figure (0.03 = 3 points). */
  rate: number;
  /** Allowed extra false alarms over the whole corpus. */
  falseAlarms: number;
  /** Allowed growth of the p95 detection latency, ms. */
  latencyMs: number;
};
export type Baseline = {
  version: 1;
  tolerance: Tolerance;
  corpus: { cases: number; labels: number; frames: number };
  accuracy: number; macroF1: number; sideAccuracy: number; falseAlarms: number; detectionP95Ms: number;
  moves: Record<string, { precision: number; recall: number }>;
  conditions: Record<string, number>;
};

export const DEFAULT_TOLERANCE: Tolerance = { rate: 0.03, falseAlarms: 2, latencyMs: 50 };

export function toBaseline(r: BenchResult, tolerance: Tolerance = DEFAULT_TOLERANCE): Baseline {
  return {
    version: 1, tolerance,
    corpus: { cases: r.cases, labels: r.labels, frames: r.frames },
    accuracy: r.accuracy, macroF1: r.macroF1, sideAccuracy: r.sideAccuracy,
    falseAlarms: r.falseAlarms, detectionP95Ms: r.latency.detectionMs.p95,
    moves: Object.fromEntries(BENCH_MOVES.map((m) => [m, { precision: r.moves[m].precision, recall: r.moves[m].recall }])),
    conditions: Object.fromEntries(Object.entries(r.conditions).map(([k, g]) => [k, g.recall])),
  };
}

export type Comparison = { regressions: string[]; improvements: string[] };

export function compareToBaseline(r: BenchResult, b: Baseline): Comparison {
  const regressions: string[] = [], improvements: string[] = [], t = b.tolerance;
  const pct = (x: number) => `${(x * 100).toFixed(1)}%`;
  if (r.labels !== b.corpus.labels || r.cases !== b.corpus.cases || r.frames !== b.corpus.frames) {
    regressions.push(`corpus changed (${r.cases} cases / ${r.labels} labels / ${r.frames} frames, baseline ${b.corpus.cases} / ${b.corpus.labels} / ${b.corpus.frames}): run npm run bench:pose:update and commit the baseline`);
  }
  const rate = (name: string, now: number, was: number | undefined) => {
    if (was === undefined) return;
    if (now < was - t.rate - 1e-9) regressions.push(`${name} ${pct(now)}, baseline ${pct(was)} (tolerance ${pct(t.rate)})`);
    else if (now > was + 1e-9) improvements.push(`${name} ${pct(now)}, baseline ${pct(was)}`);
  };
  rate('accuracy', r.accuracy, b.accuracy);
  rate('side accuracy', r.sideAccuracy, b.sideAccuracy);
  for (const m of BENCH_MOVES) {
    rate(`${m} precision`, r.moves[m].precision, b.moves[m]?.precision);
    rate(`${m} recall`, r.moves[m].recall, b.moves[m]?.recall);
  }
  for (const [k, g] of Object.entries(r.conditions)) rate(`${k} recall`, g.recall, b.conditions[k]);
  if (r.falseAlarms > b.falseAlarms + t.falseAlarms) regressions.push(`false alarms ${r.falseAlarms}, baseline ${b.falseAlarms} (tolerance +${t.falseAlarms})`);
  else if (r.falseAlarms < b.falseAlarms) improvements.push(`false alarms ${r.falseAlarms}, baseline ${b.falseAlarms}`);
  const p95 = r.latency.detectionMs.p95;
  if (p95 > b.detectionP95Ms + t.latencyMs) regressions.push(`p95 detection latency ${p95} ms, baseline ${b.detectionP95Ms} ms (tolerance +${t.latencyMs} ms)`);
  else if (p95 < b.detectionP95Ms) improvements.push(`p95 detection latency ${p95} ms, baseline ${b.detectionP95Ms} ms`);
  return { regressions, improvements };
}

// ---------- report ----------

export function formatReport(r: BenchResult, b: Baseline | null, cmp: Comparison | null): string {
  const pct = (x: number) => `${(x * 100).toFixed(1)}%`;
  const delta = (now: number, was?: number) => (was === undefined || Math.abs(now - was) < 1e-9 ? '' : ` (${now > was ? '+' : ''}${((now - was) * 100).toFixed(1)})`);
  const out: string[] = [];
  out.push('## Pose-detection accuracy benchmark', '');
  out.push(`${r.cases} clips, ${r.labels} labeled strikes, ${r.frames} frames. Accuracy **${pct(r.accuracy)}**, macro F1 ${pct(r.macroF1)}, side accuracy ${pct(r.sideAccuracy)}, false alarms ${r.falseAlarms}.`, '');
  if (cmp) {
    out.push(cmp.regressions.length ? `**Regressions vs baseline:**\n${cmp.regressions.map((x) => `- ${x}`).join('\n')}` : 'Within tolerance of the baseline.', '');
    if (cmp.improvements.length) out.push(`Better than baseline (run \`npm run bench:pose:update\` to lock in):\n${cmp.improvements.map((x) => `- ${x}`).join('\n')}`, '');
  }
  out.push('| Move | Strikes | TP | FP | FN | Precision | Recall | F1 |', '|---|---|---|---|---|---|---|---|');
  for (const m of BENCH_MOVES) {
    const s = r.moves[m], bm = b?.moves[m];
    out.push(`| ${m} | ${s.labels} | ${s.tp} | ${s.fp} | ${s.fn} | ${pct(s.precision)}${delta(s.precision, bm?.precision)} | ${pct(s.recall)}${delta(s.recall, bm?.recall)} | ${pct(s.f1)} |`);
  }
  out.push('', '| Condition | Strikes | Correct | Recall | False alarms |', '|---|---|---|---|---|');
  const labelOf = (id: string) => CONDITIONS.find((c) => c.id === id)?.label ?? id;
  for (const [k, g] of Object.entries(r.conditions)) out.push(`| ${labelOf(k)} | ${g.labels} | ${g.correct} | ${pct(g.recall)}${delta(g.recall, b?.conditions[k])} | ${g.falseAlarms} |`);
  out.push('', '| View | Strikes | Recall | False alarms |', '|---|---|---|---|');
  for (const [k, g] of Object.entries(r.views)) out.push(`| ${k} | ${g.labels} | ${pct(g.recall)} | ${g.falseAlarms} |`);
  const d = r.latency.detectionMs, cu = r.latency.computeUsPerFrame;
  out.push('', `**Latency.** Strike peak to report: p50 ${d.p50} ms, p95 ${d.p95} ms, max ${d.max} ms. Compute per frame (this machine): mean ${cu.mean} µs, p95 ${cu.p95} µs, max ${cu.max} µs.`, '');
  const cols = [...BENCH_MOVES, 'missed'];
  out.push('Confusion (rows: true move, columns: reported):', '', `| | ${cols.join(' | ')} |`, `|---|${cols.map(() => '---').join('|')}|`);
  for (const m of BENCH_MOVES) out.push(`| ${m} | ${cols.map((c) => r.confusion[m]?.[c] ?? 0).join(' | ')} |`);
  if (r.calibrationFailures.length) out.push('', `Calibration failed on ${r.calibrationFailures.length} clips, e.g. ${r.calibrationFailures[0]}`);
  if (r.failures.length) out.push('', `<details><summary>${r.failures.length} misses and false alarms</summary>`, '', ...r.failures.slice(0, 200).map((x) => `- ${x}`), ...(r.failures.length > 200 ? [`- … ${r.failures.length - 200} more`] : []), '', '</details>');
  return out.join('\n') + '\n';
}
