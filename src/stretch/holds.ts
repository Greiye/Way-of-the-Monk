import { STILLNESS_MAX_JITTER } from '../config/thresholds';
import { angle, dist2d, normalizeFrame, shoulderMid } from '../pose/geometry';
import { L, type Calibration, type PoseFrame } from '../pose/types';

export type HoldId = 'squat' | 'hamstring' | 'quad' | 'cossack';
export type HoldSpec = {
  id: HoldId; side?: 'left' | 'right'; name: string; durationS: number; cue: string;
  inPose(f: PoseFrame): boolean; depth(f: PoseFrame): number;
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
export const RITUAL: HoldSpec[] = [HOLDS.squat, HOLDS.hamstring, HOLDS['quad-left'], HOLDS['quad-right'], HOLDS['cossack-left'], HOLDS['cossack-right']];

/** Personal target: never more than 10% past previous best (0.5 when no history). */
export const targetDepth = (best: number) => (best <= 0 ? 0.5 : Math.min(1, best * 1.1));

const MAX_FRAME_GAP_MS = 200; // frame gaps (pauses, dropouts) never count as held time
const JITTER_LM = [L.nose, L.lShoulder, L.rShoulder, L.lWrist, L.rWrist, L.lKnee, L.rKnee];

export class HoldScorer {
  private heldS = 0;
  private lastT: number | null = null;
  private recent: PoseFrame[] = [];
  constructor(private spec: HoldSpec, private cal: Calibration) {}

  update(raw: PoseFrame): HoldState {
    const f = normalizeFrame(raw, this.cal.torso);
    const inPose = this.spec.inPose(f);
    if (this.lastT !== null && inPose) this.heldS += Math.min(f.t - this.lastT, MAX_FRAME_GAP_MS) / 1000;
    this.lastT = f.t;
    this.recent.push(f);
    while (this.recent.length && f.t - this.recent[0].t > 1000) this.recent.shift();
    return { inPose, heldS: this.heldS, depth: inPose ? this.spec.depth(f) : 0, stillness: this.stillness(), done: this.heldS >= this.spec.durationS };
  }

  private stillness(): number {
    if (this.recent.length < 3) return 1;
    let sum = 0;
    for (const j of JITTER_LM) for (const ax of ['x', 'y'] as const) {
      const vals = this.recent.map((f) => f.lm[j][ax]);
      const m = vals.reduce((a, b) => a + b, 0) / vals.length;
      sum += Math.sqrt(vals.reduce((a, b) => a + (b - m) ** 2, 0) / vals.length);
    }
    const jitter = sum / (JITTER_LM.length * 2);
    return clamp01(1 - jitter / (2 * STILLNESS_MAX_JITTER));
  }
}
