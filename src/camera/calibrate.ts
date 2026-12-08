import { MIN_LANDMARK_VISIBILITY } from '../config/thresholds';
import { dist, normalizeFrame, torsoLength } from '../pose/geometry';
import { L, type Calibration, type PoseFrame, type Stance, type ViewId } from '../pose/types';

export type CalibrationReason = 'not-visible' | 'moving' | 'too-close' | 'too-short';
export const CALIBRATION_MESSAGES: Record<CalibrationReason, string> = {
  'not-visible': "I can't see you. Stand in front of the camera.",
  moving: 'Hold still in your stance for 3 seconds.',
  'too-close': 'Step back so your whole body, head to feet, is visible.',
  'too-short': 'Keep holding your stance…',
};
export class CalibrationError extends Error {
  constructor(public reason: CalibrationReason) { super(CALIBRATION_MESSAGES[reason]); }
}

const CORE = [L.lShoulder, L.rShoulder, L.lHip, L.rHip];
const EXTREMES = [L.nose, L.lAnkle, L.rAnkle];
const MOVING_MAX = 0.15;

const median = (a: number[]) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
const visible = (f: PoseFrame, idx: number[]) => idx.every((i) => f.vis[i] >= MIN_LANDMARK_VISIBILITY);

function detectStance(f: PoseFrame, view: ViewId): Stance {
  const la = f.lm[L.lAnkle], ra = f.lm[L.rAnkle];
  let leftLeads: boolean;
  if (view === 'side') {
    // facing direction: nose ahead of ears
    const ears = (f.lm[L.lEar].x + f.lm[L.rEar].x) / 2;
    const facing = Math.sign(f.lm[L.nose].x - ears) || 1;
    leftLeads = (la.x - ra.x) * facing > 0;
  } else {
    // z grows toward the camera; the lead foot is closer
    leftLeads = la.z > ra.z;
  }
  return leftLeads ? 'orthodox' : 'southpaw';
}

/** Learn torso length, stance and neutral pose from >= 2 s of still stance. */
export function calibrate(frames: PoseFrame[], view: ViewId): Calibration {
  const seen = frames.filter((f) => visible(f, CORE));
  if (seen.length < frames.length * 0.8 || seen.length === 0) throw new CalibrationError('not-visible');
  if (seen.some((f) => !visible(f, EXTREMES))) throw new CalibrationError('too-close');
  const torso = median(seen.map(torsoLength));
  const n0 = normalizeFrame(seen[0], torso);
  const moving = seen.some((f) => {
    const n = normalizeFrame(f, torso);
    return [L.lWrist, L.rWrist, L.lAnkle, L.rAnkle, L.nose].some((i) => dist(n.lm[i], n0.lm[i]) > MOVING_MAX);
  });
  if (moving) throw new CalibrationError('moving');
  if (seen[seen.length - 1].t - seen[0].t < 2000) throw new CalibrationError('too-short');
  const neutral = seen[Math.floor(seen.length / 2)];
  return { torso, stance: detectStance(neutral, view), view, neutral };
}
