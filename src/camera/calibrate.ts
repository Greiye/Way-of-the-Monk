import { MIN_LANDMARK_VISIBILITY } from '../config/thresholds';
import { normalizeFrame, torsoLength } from '../pose/geometry';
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
const Z_WEIGHT = 0.25; // MediaPipe depth is noisy; down-weight it for stillness
const moved = (a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }) => Math.hypot(a.x - b.x, a.y - b.y, (a.z - b.z) * Z_WEIGHT);

const median = (a: number[]) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
const visible = (f: PoseFrame, idx: number[]) => idx.every((i) => f.vis[i] >= MIN_LANDMARK_VISIBILITY);
// Side view: the far side is occluded, so one of each left/right pair is enough.
const PAIRS: [number, number][] = [[L.lShoulder, L.rShoulder], [L.lHip, L.rHip], [L.lAnkle, L.rAnkle]];
const visibleFor = (f: PoseFrame, idx: number[], view: ViewId) => view !== 'side'
  ? visible(f, idx)
  : idx.every((i) => { const pair = PAIRS.find((p) => p.includes(i)); return pair ? pair.some((j) => f.vis[j] >= MIN_LANDMARK_VISIBILITY) : f.vis[i] >= MIN_LANDMARK_VISIBILITY; });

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
  const seen = frames.filter((f) => visibleFor(f, CORE, view));
  if (seen.length < frames.length * 0.8 || seen.length === 0) throw new CalibrationError('not-visible');
  if (seen.some((f) => !visibleFor(f, EXTREMES, view))) throw new CalibrationError('too-close');
  const torso = median(seen.map(torsoLength));
  const norm = seen.map((f) => normalizeFrame(f, torso));
  const KEY_LM = [L.lWrist, L.rWrist, L.lAnkle, L.rAnkle, L.nose];
  // stillness is judged against each landmark's median position (robust to single noisy frames)
  const ref = Object.fromEntries(KEY_LM.map((i) => [i, {
    x: median(norm.map((n) => n.lm[i].x)), y: median(norm.map((n) => n.lm[i].y)), z: median(norm.map((n) => n.lm[i].z)),
  }]));
  const moving = norm.some((n) => KEY_LM.some((i) => moved(n.lm[i], ref[i]) > MOVING_MAX));
  if (moving) throw new CalibrationError('moving');
  if (seen[seen.length - 1].t - seen[0].t < 2000) throw new CalibrationError('too-short');
  const neutral = seen[Math.floor(seen.length / 2)];
  const orthodoxVotes = seen.filter((f) => detectStance(f, view) === 'orthodox').length;
  return { torso, stance: orthodoxVotes * 2 >= seen.length ? 'orthodox' : 'southpaw', view, neutral };
}

/** One stance for every camera: the side view sees foot order best, else the first calibrated view. */
export function unifyStance(cals: Partial<Record<ViewId, Calibration>>): Partial<Record<ViewId, Calibration>> {
  const ref = cals.side ?? Object.values(cals)[0];
  if (!ref) return cals;
  return Object.fromEntries(Object.entries(cals).map(([v, c]) => [v, { ...c!, stance: ref.stance }])) as Partial<Record<ViewId, Calibration>>;
}
