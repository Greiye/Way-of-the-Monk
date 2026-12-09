import { STILLNESS_MAX_JITTER } from '../config/thresholds';
import { angle, dist2d, normalizeFrame, shoulderMid } from '../pose/geometry';
import type { BodyMode } from '../camera/config';
import { L, type Calibration, type PoseFrame } from '../pose/types';

export type HoldId = 'squat' | 'hamstring' | 'quad' | 'cossack' | 'reach' | 'shoulder' | 'side-bend';
export type HoldSpec = {
  id: HoldId; side?: 'left' | 'right'; name: string; durationS: number; cue: string;
  /** f and n0 (the calibrated neutral stance) are normalized frames. */
  inPose(f: PoseFrame, n0: PoseFrame): boolean; depth(f: PoseFrame, n0: PoseFrame): number;
  /** Landmarks used for stillness (default includes knees). */
  jitter?: number[];
};
export type HoldState = { inPose: boolean; heldS: number; depth: number; stillness: number; done: boolean };

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const kneeY = (f: PoseFrame) => (f.lm[L.lKnee].y + f.lm[L.rKnee].y) / 2;
const hinge = (f: PoseFrame) => (Math.acos(Math.max(-1, Math.min(1, -shoulderMid(f).y))) * 180) / Math.PI;
const sideIdx = (s: 'left' | 'right') => s === 'left'
  ? { hip: L.lHip, knee: L.lKnee, ankle: L.lAnkle, oHip: L.rHip, oKnee: L.rKnee, oAnkle: L.rAnkle }
  : { hip: L.rHip, knee: L.rKnee, ankle: L.rAnkle, oHip: L.lHip, oKnee: L.lKnee, oAnkle: L.lAnkle };

// All functions take normalized frames (hip-mid origin, torso units, y down).
const squat: HoldSpec = {
  id: 'squat', name: 'Deep squat hold', durationS: 30, cue: 'Sit your hips down between your heels',
  inPose: (f) => kneeY(f) < 0.15,
  depth: (f) => clamp01((0.5 - kneeY(f)) / 0.5),
};
const hamstring: HoldSpec = {
  id: 'hamstring', name: 'Standing hamstring hinge', durationS: 30, cue: 'Hinge at the hips, legs long',
  inPose: (f) => hinge(f) >= 45 && kneeY(f) > 0.3,
  depth: (f) => clamp01(hinge(f) / 90),
};
function quad(side: 'left' | 'right'): HoldSpec {
  const i = sideIdx(side);
  const d = (f: PoseFrame) => dist2d(f.lm[i.ankle], f.lm[i.hip]);
  return {
    id: 'quad', side, name: `Standing quad stretch (${side})`, durationS: 20, cue: 'Heel to glute, knees together',
    inPose: (f) => d(f) < 0.6, depth: (f) => clamp01((0.9 - d(f)) / 0.6),
  };
}
function cossack(side: 'left' | 'right'): HoldSpec {
  const i = sideIdx(side);
  const bent = (f: PoseFrame) => angle(f.lm[i.hip], f.lm[i.knee], f.lm[i.ankle]);
  const straight = (f: PoseFrame) => angle(f.lm[i.oHip], f.lm[i.oKnee], f.lm[i.oAnkle]);
  const spread = (f: PoseFrame) => Math.abs(f.lm[L.lAnkle].x - f.lm[L.rAnkle].x);
  return {
    id: 'cossack', side, name: `Cossack lunge (${side})`, durationS: 20, cue: 'Sit into the bent knee, other leg straight',
    inPose: (f) => spread(f) > 0.9 && bent(f) < 130 && straight(f) > 150,
    depth: (f) => clamp01((160 - bent(f)) / 70),
  };
}

export const HOLDS = {
  squat, hamstring, 'quad-left': quad('left'), 'quad-right': quad('right'), 'cossack-left': cossack('left'), 'cossack-right': cossack('right'),
};
// ── Upper-body holds (head-to-hips framing). Image x grows toward the player's left.
const UPPER_JITTER = [L.nose, L.lShoulder, L.rShoulder, L.lElbow, L.rElbow, L.lWrist, L.rWrist];
const wristY = (f: PoseFrame) => (f.lm[L.lWrist].y + f.lm[L.rWrist].y) / 2;
const reach: HoldSpec = {
  id: 'reach', name: 'Overhead reach', durationS: 20, cue: 'Both arms straight up, reach tall', jitter: UPPER_JITTER,
  inPose: (f) => f.lm[L.lWrist].y < f.lm[L.nose].y - 0.3 && f.lm[L.rWrist].y < f.lm[L.nose].y - 0.3,
  depth: (f) => clamp01((f.lm[L.nose].y - wristY(f) - 0.2) / 0.6),
};
function shoulder(side: 'left' | 'right'): HoldSpec {
  const w = side === 'left' ? L.lWrist : L.rWrist, dir = side === 'left' ? 1 : -1; // left arm crosses toward the right (−x)
  // measured against the calibrated stance so a turned (45°) body doesn't skew it
  const across = (f: PoseFrame, n0: PoseFrame) => (shoulderMid(f).x - f.lm[w].x - (shoulderMid(n0).x - n0.lm[w].x)) * dir;
  const chest = (f: PoseFrame) => f.lm[w].y > -1.4 && f.lm[w].y < -0.5;
  return {
    id: 'shoulder', side, name: `Cross-body shoulder stretch (${side})`, durationS: 20, cue: `Pull your ${side} arm across your chest`, jitter: UPPER_JITTER,
    inPose: (f, n0) => across(f, n0) > 0.25 && chest(f), depth: (f, n0) => clamp01(across(f, n0) / 0.6),
  };
}
function sideBend(side: 'left' | 'right'): HoldSpec {
  const dir = side === 'left' ? 1 : -1;
  const tilt = (f: PoseFrame) => { const s = shoulderMid(f); return (Math.atan2(s.x, -s.y) * 180 / Math.PI) * dir; };
  return {
    id: 'side-bend', side, name: `Standing side bend (${side})`, durationS: 20, cue: `Arm overhead, lean to your ${side}`, jitter: UPPER_JITTER,
    inPose: (f) => tilt(f) >= 12, depth: (f) => clamp01(tilt(f) / 30),
  };
}
export const UPPER_RITUAL: HoldSpec[] = [reach, shoulder('left'), shoulder('right'), sideBend('left'), sideBend('right')];

export const RITUAL: HoldSpec[] = [HOLDS.squat, HOLDS.hamstring, HOLDS['quad-left'], HOLDS['quad-right'], HOLDS['cossack-left'], HOLDS['cossack-right']];

/** Personal target: never more than 10% past previous best (0.5 when no history). */
export const ritualFor = (body: BodyMode): HoldSpec[] => (body === 'upper' ? UPPER_RITUAL : RITUAL);

export const targetDepth = (best: number) => (best <= 0 ? 0.5 : Math.min(1, best * 1.1));

const MAX_FRAME_GAP_MS = 200; // frame gaps (pauses, dropouts) never count as held time
const JITTER_LM = [L.nose, L.lShoulder, L.rShoulder, L.lWrist, L.rWrist, L.lKnee, L.rKnee];

export class HoldScorer {
  private heldS = 0;
  private lastT: number | null = null;
  private recent: PoseFrame[] = [];
  private n0: PoseFrame;
  constructor(private spec: HoldSpec, private cal: Calibration) { this.n0 = normalizeFrame(cal.neutral, cal.torso); }

  update(raw: PoseFrame): HoldState {
    const f = normalizeFrame(raw, this.cal.torso);
    const inPose = this.spec.inPose(f, this.n0);
    if (this.lastT !== null && inPose) this.heldS += Math.min(f.t - this.lastT, MAX_FRAME_GAP_MS) / 1000;
    this.lastT = f.t;
    this.recent.push(f);
    while (this.recent.length && f.t - this.recent[0].t > 1000) this.recent.shift();
    return { inPose, heldS: this.heldS, depth: inPose ? this.spec.depth(f, this.n0) : 0, stillness: this.stillness(), done: this.heldS >= this.spec.durationS };
  }

  private stillness(): number {
    if (this.recent.length < 3) return 1;
    let sum = 0;
    const lms = this.spec.jitter ?? JITTER_LM;
    for (const j of lms) for (const ax of ['x', 'y'] as const) {
      const vals = this.recent.map((f) => f.lm[j][ax]);
      const m = vals.reduce((a, b) => a + b, 0) / vals.length;
      sum += Math.sqrt(vals.reduce((a, b) => a + (b - m) ** 2, 0) / vals.length);
    }
    const jitter = sum / (lms.length * 2);
    return clamp01(1 - jitter / (2 * STILLNESS_MAX_JITTER));
  }
}
