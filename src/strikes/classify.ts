import { angle, hipRotation, normalizeFrame } from '../pose/geometry';
import { L, type Calibration, type PoseFrame } from '../pose/types';
import type { MoveId, Side } from '../form/types';
import type { StrikeWindow } from './segmenter';

export const HOOK_TRAVEL_MIN = 0.3;
const STRAIGHT_ELBOW_MIN = 140;
const ROUNDHOUSE_HIP_MIN = 40;

export type Classified = { move: MoveId; side: Side; confidence: number };

const leadIsLeft = (cal: Calibration) => cal.stance === 'orthodox';

export function peakFrame(frames: PoseFrame[], tPeak: number): PoseFrame {
  return frames.reduce((b, f) => (Math.abs(f.t - tPeak) < Math.abs(b.t - tPeak) ? f : b), frames[0]);
}

export function classifyStrike(w: StrikeWindow, cal: Calibration): Classified | null {
  const frames = w.frames[cal.view];
  if (!frames || frames.length < 3) return null;
  const conf = w.lowVis ? 0.4 : cal.view === 'front' ? 0.7 : 0.9;
  const norm = frames.map((f) => normalizeFrame(f, cal.torso));
  const peak = peakFrame(norm, w.tPeak);
  const leftLead = leadIsLeft(cal);

  if (w.limb === 'head') {
    const n0 = normalizeFrame(cal.neutral, cal.torso);
    const dx = peak.lm[L.nose].x - n0.lm[L.nose].x, dz = peak.lm[L.nose].z - n0.lm[L.nose].z;
    // lead side is +x (player's left) for orthodox in front view; in side view lateral lives in z (-x)
    const toLeft = cal.view === 'side' ? -dz > 0 : dx > 0;
    return { move: 'slip', side: toLeft === leftLead ? 'lead' : 'rear', confidence: conf * 0.9 };
  }

  if (w.limb === 'lw' || w.limb === 'rw') {
    const isLeft = w.limb === 'lw';
    const side: Side = isLeft === leftLead ? 'lead' : 'rear';
    const [sh, el, wr] = isLeft ? [L.lShoulder, L.lElbow, L.lWrist] : [L.rShoulder, L.rElbow, L.rWrist];
    const elbowAtPeak = angle(peak.lm[sh], peak.lm[el], peak.lm[wr]);
    const before = norm.filter((f) => f.t <= w.tPeak);
    const p = peak.lm[wr];
    const up = Math.max(...before.map((f) => f.lm[wr].y - p.y));
    const horiz = Math.max(...before.map((f) => Math.hypot(f.lm[wr].x - p.x, f.lm[wr].z - p.z)));
    const lateral = Math.max(...before.map((f) => Math.abs(f.lm[wr].x - p.x)));
    const straight = elbowAtPeak >= STRAIGHT_ELBOW_MIN || (cal.view === 'front' && lateral < 0.25 && up < 0.25);
    if (straight) return { move: side === 'lead' ? 'jab' : 'cross', side, confidence: conf };
    if (up > horiz && up > 0.2) return { move: 'uppercut', side, confidence: conf };
    if (horiz >= HOOK_TRAVEL_MIN) return { move: 'hook', side, confidence: conf };
    return { move: side === 'lead' ? 'jab' : 'cross', side, confidence: conf * 0.5 };
  }

  const isLeft = w.limb === 'la';
  const side: Side = isLeft === leftLead ? 'lead' : 'rear';
  const rawPeak = peakFrame(frames, w.tPeak);
  const rot = hipRotation(rawPeak, cal.neutral);
  return { move: rot >= ROUNDHOUSE_HIP_MIN ? 'roundhouse' : 'teep', side, confidence: conf };
}
