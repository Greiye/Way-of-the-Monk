import { bestView, bodyOf, type CameraConfig } from '../camera/config';
import type { Calibration, ViewId } from '../pose/types';
import type { StrikeWindow } from '../strikes/segmenter';
import { checksFor } from './checks';
import type { CheckResult, MoveId, Side } from './types';

const WEAK_FACTOR = 0.6;
const MIN_CONFIDENCE = 0.5;

export type StrikeEvaluation = { results: CheckResult[]; score: number; cue?: string };

/** pass = 1, warn = 0.5, fail = 0 over scored checks; uncertain/unavailable excluded. */
export function scoreResults(results: CheckResult[]): number {
  const scored = results.filter((r) => r.status === 'pass' || r.status === 'warn' || r.status === 'fail');
  if (!scored.length) return 0;
  return scored.reduce((s, r) => s + (r.status === 'pass' ? 1 : r.status === 'warn' ? 0.5 : 0), 0) / scored.length;
}

export function sideOfLimb(limb: StrikeWindow['limb'], cal: Calibration): Side {
  const left = limb === 'lw' || limb === 'la';
  return left === (cal.stance === 'orthodox') ? 'lead' : 'rear';
}

export function evaluateStrike(w: StrikeWindow, move: MoveId, cfg: CameraConfig, cals: Partial<Record<ViewId, Calibration>>): StrikeEvaluation {
  const anyCal = Object.values(cals)[0]!;
  const side: Side = w.limb === 'head' ? 'lead' : sideOfLimb(w.limb, anyCal);
  const upper = bodyOf(cfg) === 'upper';
  const results: CheckResult[] = checksFor(move).map((c) => {
    if (upper && c.needsLegs) return { id: c.id, status: 'unavailable', confidence: 0, cue: 'needs full body' };
    const bv = bestView(c.id, cfg);
    if (!bv) return { id: c.id, status: 'unavailable', confidence: 0, cue: 'needs side cam' };
    const frames = w.frames[bv.view], cal = cals[bv.view];
    if (!frames || frames.length < 3 || !cal) return { id: c.id, status: 'uncertain', confidence: 0 };
    const r = c.run(frames, { cal, tPeak: w.tPeak, t1: w.t1, side, move });
    const confidence = r.confidence * (bv.suit === 'weak' ? WEAK_FACTOR : 1);
    if (w.lowVis || confidence < MIN_CONFIDENCE) return { id: c.id, status: 'uncertain', confidence, value: r.value };
    return { id: c.id, status: r.status, confidence, value: r.value, cue: r.status === 'pass' ? undefined : c.cue };
  });
  let cue: string | undefined;
  if (w.lowVis) cue = w.limb === 'la' || w.limb === 'ra' ? "Step back — I can't see your legs" : "Step back — I can't see your arms";
  else cue = results.find((r) => r.status === 'fail')?.cue;
  return { results, score: scoreResults(results), cue };
}
