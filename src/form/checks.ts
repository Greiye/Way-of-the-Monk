import * as T from '../config/thresholds';
import { angle, dist2d, hipMid, hipRotation, normalizeFrame, torsoAngle } from '../pose/geometry';
import { L, type Calibration, type PoseFrame } from '../pose/types';
import type { CheckContext, CheckId, FormCheck, MoveId, Side } from './types';

type Grade = { status: 'pass' | 'warn' | 'fail'; confidence: number; value: number };

/** Grade a value against a threshold; warn band = WARN_BAND of |threshold| (min 0.05). */
export function grade(value: number, threshold: number, higherIsBetter: boolean, confidence = 0.9): Grade {
  const band = Math.max(0.05, Math.abs(threshold) * T.WARN_BAND);
  const ok = higherIsBetter ? value >= threshold : value <= threshold;
  const near = higherIsBetter ? value >= threshold - band : value <= threshold + band;
  return { status: ok ? 'pass' : near ? 'warn' : 'fail', confidence, value };
}

const norm = (frames: PoseFrame[], cal: Calibration) => frames.map((f) => normalizeFrame(f, cal.torso));
const leftLeads = (cal: Calibration) => cal.stance === 'orthodox';
/** Is the player's left limb the one on `side`? */
const isLeft = (cal: Calibration, side: Side) => (side === 'lead') === leftLeads(cal);
/** Facing direction in image x: +1 if nose is ahead of the ears. */
const facing = (cal: Calibration) => {
  const n = cal.neutral.lm;
  return Math.sign(n[L.nose].x - (n[L.lEar].x + n[L.rEar].x) / 2) || 1;
};
const viewScale = (cal: Calibration) => (cal.view === '45' ? Math.SQRT1_2 : 1);

const GUARD_HANDS: Record<MoveId, (side: Side) => Side[]> = {
  jab: () => ['rear'], hook: (s) => [s === 'lead' ? 'rear' : 'lead'], cross: () => ['lead'], uppercut: (s) => [s === 'lead' ? 'rear' : 'lead'],
  roundhouse: (s) => [s === 'rear' ? 'lead' : 'rear'], teep: () => ['lead', 'rear'], slip: () => ['lead', 'rear'],
};

const wristOf = (cal: Calibration, side: Side) => (isLeft(cal, side) ? L.lWrist : L.rWrist);
const maxHandToNose = (fs: PoseFrame[], wrists: number[]) =>
  Math.max(...fs.flatMap((f) => wrists.map((w) => dist2d(f.lm[w], f.lm[L.nose]))));

function footYaw(f: PoseFrame, heel: number, toe: number) {
  return (Math.atan2(f.lm[toe].x - f.lm[heel].x, f.lm[toe].z - f.lm[heel].z) * 180) / Math.PI;
}
const angDiff = (a: number, b: number) => { const d = Math.abs(a - b) % 360; return d > 180 ? 360 - d : d; };

const PUNCHES: MoveId[] = ['jab', 'cross', 'hook', 'uppercut'];
export const KICKS: MoveId[] = ['roundhouse', 'teep'];

export const CHECKS: FormCheck[] = [
  {
    id: 'guard', moves: ['jab', 'cross', 'hook', 'uppercut', 'roundhouse', 'teep'], cue: 'Hands up',
    run: (frames, { cal, side, move }) => {
      const wrists = GUARD_HANDS[move](side).map((s) => wristOf(cal, s));
      return grade(maxHandToNose(norm(frames, cal), wrists), T.GUARD_MAX_WRIST_TO_NOSE, false);
    },
  },
  {
    id: 'slip-hands', moves: ['slip'], cue: 'Keep hands up',
    run: (frames, { cal }) => grade(maxHandToNose(norm(frames, cal), [L.lWrist, L.rWrist]), T.GUARD_MAX_WRIST_TO_NOSE, false),
  },
  {
    id: 'chin', moves: PUNCHES, cue: 'Chin down',
    run: (frames, { cal }) => {
      const v = Math.min(...norm(frames, cal).map((f) => f.lm[L.nose].y - (f.lm[L.lEar].y + f.lm[L.rEar].y) / 2));
      return grade(v, T.CHIN_MIN_NOSE_BELOW_EARS, true);
    },
  },
  {
    id: 'recovery', moves: [...PUNCHES, ...KICKS, 'slip'], cue: 'Snap it back',
    run: (_f, { tPeak, t1 }) => grade(t1 - tPeak, T.RECOVERY_MAX_MS, false),
  },
  {
    id: 'punch-extension', moves: ['jab', 'cross'], cue: 'Full extension',
    run: (frames, { cal, side }) => {
      const l = isLeft(cal, side);
      const [s, e, w] = l ? [L.lShoulder, L.lElbow, L.lWrist] : [L.rShoulder, L.rElbow, L.rWrist];
      return grade(Math.max(...frames.map((f) => angle(f.lm[s], f.lm[e], f.lm[w]))), T.PUNCH_MIN_ELBOW_ANGLE, true);
    },
  },
  {
    id: 'cross-rotation', moves: ['cross'], cue: 'Turn the hip',
    run: (frames, { cal }) => grade(Math.max(...frames.map((f) => hipRotation(f, cal.neutral))), T.CROSS_MIN_HIP_ROTATION, true),
  },
  {
    id: 'hook-elbow', moves: ['hook'], cue: 'Elbow up, ninety degrees',
    run: (frames, { cal, side }) => {
      const l = isLeft(cal, side);
      const [s, e, w] = l ? [L.lShoulder, L.lElbow, L.lWrist] : [L.rShoulder, L.rElbow, L.rWrist];
      // judge at impact: the frame where the elbow is highest
      const p = frames.reduce((b, f) => (f.lm[e].y < b.lm[e].y ? f : b), frames[0]);
      const a = angle(p.lm[s], p.lm[e], p.lm[w]);
      const off = a < T.HOOK_ELBOW_MIN ? T.HOOK_ELBOW_MIN - a : a > T.HOOK_ELBOW_MAX ? a - T.HOOK_ELBOW_MAX : 0;
      const g = grade(off, 0, false);
      if (off > 0 && off <= (T.HOOK_ELBOW_MAX - T.HOOK_ELBOW_MIN) * T.WARN_BAND) g.status = 'warn';
      return { ...g, value: a };
    },
  },
  {
    id: 'uppercut-dip', moves: ['uppercut'], cue: 'Dip first', needsLegs: true,
    run: (frames, { cal, tPeak }) => {
      const legLen = (f: PoseFrame) => (f.lm[L.lAnkle].y + f.lm[L.rAnkle].y) / 2; // ankle below hip-mid (normalized)
      const n0 = legLen(normalizeFrame(cal.neutral, cal.torso));
      const before = norm(frames, cal).filter((f) => f.t <= tPeak);
      return grade(Math.max(...before.map((f) => n0 - legLen(f))), T.UPPERCUT_MIN_DIP, true);
    },
  },
  {
    id: 'hip-turnover', moves: ['roundhouse'], cue: 'Turn the hip over',
    run: (frames, { cal }) => grade(Math.max(...frames.map((f) => hipRotation(f, cal.neutral))), T.ROUNDHOUSE_MIN_HIP_ROTATION, true),
  },
  {
    id: 'pivot', moves: ['roundhouse'], cue: 'Pivot the standing foot', needsLegs: true,
    run: (frames, { cal, side }) => {
      // standing foot = the leg that isn't kicking
      const standLeft = !isLeft(cal, side);
      const [h, t] = standLeft ? [L.lHeel, L.lFoot] : [L.rHeel, L.rFoot];
      const y0 = footYaw(cal.neutral, h, t);
      return grade(Math.max(...frames.map((f) => angDiff(footYaw(f, h, t), y0))), T.PIVOT_MIN_FOOT_ROTATION, true);
    },
  },
  {
    id: 'kick-height', moves: ['roundhouse'], cue: 'Higher', needsLegs: true,
    run: (frames, { cal, side }) => {
      const a = isLeft(cal, side) ? L.lAnkle : L.rAnkle;
      return grade(Math.max(...norm(frames, cal).map((f) => -f.lm[a].y)), T.KICK_BODY_MIN_HEIGHT, true);
    },
  },
  {
    id: 'lean-back', moves: KICKS, cue: "Don't lean back",
    run: (frames) => grade(Math.max(...frames.map(torsoAngle)), T.LEAN_BACK_MAX_TORSO_ANGLE, false),
  },
  {
    id: 'teep-hip', moves: ['teep'], cue: 'Push with the hip', needsLegs: true,
    run: (frames, { cal, side }) => {
      const stand = isLeft(cal, side) ? L.rAnkle : L.lAnkle;
      const dir = facing(cal), k = viewScale(cal);
      const fwd = (f: PoseFrame) => ((hipMid(f).x - f.lm[stand].x) * dir) / cal.torso / k;
      const f0 = fwd(cal.neutral);
      return grade(Math.max(...frames.map((f) => fwd(f) - f0)), T.TEEP_MIN_HIP_FORWARD, true);
    },
  },
  {
    id: 'slip-depth', moves: ['slip'], cue: 'Slip off the line',
    run: (frames, { cal }) => {
      const n0 = normalizeFrame(cal.neutral, cal.torso).lm[L.nose];
      const lat = (f: PoseFrame) => {
        const p = f.lm[L.nose];
        return cal.view === 'side' ? Math.abs(p.z - n0.z) : Math.abs(p.x - n0.x) / viewScale(cal);
      };
      return grade(Math.max(...norm(frames, cal).map(lat)), T.SLIP_MIN_HEAD_OFFSET, true);
    },
  },
];

export const CHECK_BY_ID = Object.fromEntries(CHECKS.map((c) => [c.id, c])) as Record<CheckId, FormCheck>;
export const checksFor = (move: MoveId) => CHECKS.filter((c) => c.moves.includes(move));
export type { CheckContext };
