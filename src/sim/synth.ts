// Synthetic pose sequences for tests. World frame: torso = 1 unit, X = player's left,
// Y down, Z forward (toward the front camera). Hip-mid at origin.
import { L, type PoseFrame, type Stance, type Vec3, type ViewId } from '../pose/types';

export type SynthSeq =
  | 'stance' | 'walk' | 'jog' | 'jab' | 'cross' | 'hook' | 'uppercut' | 'roundhouse' | 'teep' | 'slip'
  | 'point-left' | 'point-right' | 'squat-hold' | 'hamstring-hold' | 'quad-hold' | 'cossack-hold'
  | 'guard-drop-jab' | 'lean-back-roundhouse' | 'no-pivot-roundhouse' | 'lift-teep' | 'empty'
  | 'arm-pump' | 'reach-hold' | 'shoulder-hold' | 'side-bend-hold';

export type SynthOpts = {
  view?: ViewId; stance?: Stance; fps?: number; noise?: number;
  dropLimb?: 'leftLeg' | 'rightLeg'; seconds?: number; holdMs?: number; t0?: number;
  /** Upper-body framing: legs are below the image and untracked. */
  upperOnly?: boolean;
  /**
   * Webcam-like tracking trouble on these landmarks: visibility wanders across the 0.5 line
   * and, while low, the reported position jumps around (as MediaPipe guesses).
   */
  flicker?: number[];
};

type Pose = Vec3[];
const v = (x: number, y: number, z: number): Vec3 => ({ x, y, z });
/** Virtual camera image the simulated player is drawn into. */
export const SIM_FRAME = { w: 720, h: 600 };
const SCALE = 200, CX = 360, CY = 300;

function blank(): Pose { return Array.from({ length: 33 }, () => v(0, 0, 0)); }
function clone(p: Pose): Pose { return p.map((q) => ({ ...q })); }

function fillDerived(p: Pose): Pose {
  const n = p[L.nose];
  [1, 2, 3].forEach((i) => (p[i] = v(n.x + 0.04 * (i === 1 ? 0.5 : i === 2 ? 1 : 1.5), n.y - 0.04, n.z - 0.02)));
  [4, 5, 6].forEach((i) => (p[i] = v(n.x - 0.04 * (i === 4 ? 0.5 : i === 5 ? 1 : 1.5), n.y - 0.04, n.z - 0.02)));
  p[9] = v(n.x + 0.03, n.y + 0.06, n.z); p[10] = v(n.x - 0.03, n.y + 0.06, n.z);
  for (const [w, hs] of [[L.lWrist, [17, 19, 21]], [L.rWrist, [18, 20, 22]]] as const)
    hs.forEach((h) => (p[h] = { ...p[w] }));
  return p;
}

/** Orthodox fight stance (left foot forward), guard up. */
function fightStance(): Pose {
  const p = blank();
  p[L.nose] = v(0, -1.3, 0.1); p[L.lEar] = v(0.08, -1.32, 0); p[L.rEar] = v(-0.08, -1.32, 0);
  p[L.lShoulder] = v(0.22, -1, 0.05); p[L.rShoulder] = v(-0.22, -1, -0.05);
  p[L.lElbow] = v(0.25, -0.7, 0.25); p[L.lWrist] = v(0.15, -1.15, 0.35);
  p[L.rElbow] = v(-0.25, -0.7, 0.15); p[L.rWrist] = v(-0.12, -1.15, 0.25);
  p[L.lHip] = v(0.15, 0, 0.05); p[L.rHip] = v(-0.15, 0, -0.05);
  p[L.lKnee] = v(0.2, 0.5, 0.3); p[L.lAnkle] = v(0.2, 1.0, 0.35); p[L.lHeel] = v(0.2, 1.05, 0.28); p[L.lFoot] = v(0.2, 1.05, 0.5);
  p[L.rKnee] = v(-0.2, 0.5, -0.25); p[L.rAnkle] = v(-0.2, 1.0, -0.35); p[L.rHeel] = v(-0.2, 1.05, -0.42); p[L.rFoot] = v(-0.25, 1.05, -0.22);
  return fillDerived(p);
}

/** Square relaxed standing pose, hands down. */
function standing(): Pose {
  const p = blank();
  p[L.nose] = v(0, -1.3, 0.1); p[L.lEar] = v(0.08, -1.32, 0); p[L.rEar] = v(-0.08, -1.32, 0);
  p[L.lShoulder] = v(0.22, -1, 0); p[L.rShoulder] = v(-0.22, -1, 0);
  p[L.lElbow] = v(0.26, -0.55, 0); p[L.lWrist] = v(0.27, -0.1, 0.02);
  p[L.rElbow] = v(-0.26, -0.55, 0); p[L.rWrist] = v(-0.27, -0.1, 0.02);
  p[L.lHip] = v(0.15, 0, 0); p[L.rHip] = v(-0.15, 0, 0);
  p[L.lKnee] = v(0.15, 0.5, 0.02); p[L.lAnkle] = v(0.15, 1.0, 0); p[L.lHeel] = v(0.15, 1.05, -0.07); p[L.lFoot] = v(0.17, 1.05, 0.15);
  p[L.rKnee] = v(-0.15, 0.5, 0.02); p[L.rAnkle] = v(-0.15, 1.0, 0); p[L.rHeel] = v(-0.15, 1.05, -0.07); p[L.rFoot] = v(-0.17, 1.05, 0.15);
  return fillDerived(p);
}

const UPPER = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22];
const rotY = (q: Vec3, deg: number, o: Vec3 = v(0, 0, 0)): Vec3 => {
  const a = (deg * Math.PI) / 180, x = q.x - o.x, z = q.z - o.z;
  return v(o.x + x * Math.cos(a) + z * Math.sin(a), q.y, o.z - x * Math.sin(a) + z * Math.cos(a));
};
function rotate(p: Pose, deg: number, idx: number[]): Pose { idx.forEach((i) => (p[i] = rotY(p[i], deg))); return p; }
function shift(p: Pose, d: Vec3, idx: number[]): Pose { idx.forEach((i) => (p[i] = v(p[i].x + d.x, p[i].y + d.y, p[i].z + d.z))); return p; }
function set(p: Pose, j: Record<number, Vec3>): Pose { for (const k in j) p[+k] = j[k]; return fillDerived(p); }

type Key = { at: number; pose: Pose };
const S = fightStance;

/** Wrap a strike: stance 0.3 s, out over `out` s, back over `back` s, stance 0.3 s. */
function strike(peak: Pose, out = 0.25, back = 0.3, mid?: Pose): Key[] {
  const k: Key[] = [{ at: 0, pose: S() }, { at: 0.3, pose: S() }];
  if (mid) k.push({ at: 0.3 + out * 0.5, pose: mid });
  k.push({ at: 0.3 + out, pose: peak }, { at: 0.3 + out + 0.05, pose: peak });
  k.push({ at: 0.35 + out + back, pose: S() }, { at: 0.65 + out + back, pose: S() });
  return k;
}

/** Strike timing in seconds: out = stance to peak, back = peak to stance (see `strike`). */
const STRIKE_SHAPE: Partial<Record<SynthSeq, { out: number; back: number }>> = {
  jab: { out: 0.25, back: 0.3 }, 'guard-drop-jab': { out: 0.25, back: 0.3 }, cross: { out: 0.25, back: 0.3 },
  hook: { out: 0.3, back: 0.3 }, uppercut: { out: 0.35, back: 0.3 },
  roundhouse: { out: 0.35, back: 0.4 }, 'lean-back-roundhouse': { out: 0.35, back: 0.4 }, 'no-pivot-roundhouse': { out: 0.35, back: 0.4 },
  teep: { out: 0.3, back: 0.35 }, 'lift-teep': { out: 0.3, back: 0.35 }, slip: { out: 0.25, back: 0.3 },
};
function shaped(seq: SynthSeq, peak: Pose, mid?: Pose): Key[] {
  const s = STRIKE_SHAPE[seq]!;
  return strike(peak, s.out, s.back, mid);
}
/** Seconds into a strike sequence at which the strike peaks (null for non-strike sequences). */
export function strikePeakSeconds(seq: SynthSeq): number | null {
  const s = STRIKE_SHAPE[seq];
  return s ? 0.3 + s.out : null;
}

function jabPeak(dropGuard = false): Pose {
  const p = set(S(), { [L.lElbow]: v(0.2, -1.03, 0.5), [L.lWrist]: v(0.18, -1.06, 0.94) });
  if (dropGuard) set(p, { [L.rElbow]: v(-0.3, -0.6, 0.05), [L.rWrist]: v(-0.35, -0.3, 0.1) });
  return p;
}
function crossPeak(): Pose {
  const p = rotate(S(), 40, [...UPPER, L.lHip, L.rHip]);
  set(p, { [L.rElbow]: v(-0.12, -1.03, 0.5), [L.rWrist]: v(-0.04, -1.06, 0.95), [L.rHeel]: v(-0.2, 0.95, -0.42) });
  return p;
}
function hookPeak(): Pose {
  const p = rotate(S(), -25, [...UPPER, L.lHip, L.rHip]);
  set(p, { [L.lElbow]: v(0.48, -0.98, 0.32), [L.lWrist]: v(0.25, -1.0, 0.7), [L.lFoot]: v(0.36, 1.05, 0.38) });
  return p;
}
function hookMid(): Pose {
  return set(S(), { [L.lElbow]: v(0.5, -0.9, 0.15), [L.lWrist]: v(0.6, -1.0, 0.4) });
}
function dip(p: Pose, d = 0.12): Pose {
  shift(p, v(0, d, 0), [...UPPER, L.lHip, L.rHip]);
  p[L.lKnee] = v(p[L.lKnee].x, p[L.lKnee].y + d * 0.5, p[L.lKnee].z + 0.06);
  p[L.rKnee] = v(p[L.rKnee].x, p[L.rKnee].y + d * 0.5, p[L.rKnee].z + 0.06);
  return p;
}
function uppercutLow(): Pose { return dip(set(S(), { [L.rElbow]: v(-0.25, -0.55, 0.2), [L.rWrist]: v(-0.12, -0.75, 0.3) })); }
function uppercutPeak(): Pose {
  const p = rotate(S(), 20, [...UPPER, L.lHip, L.rHip]);
  return set(p, { [L.rElbow]: v(-0.15, -0.95, 0.4), [L.rWrist]: v(-0.05, -1.3, 0.45) });
}
function roundhousePeak(opts: { lean?: number; pivot?: boolean } = {}): Pose {
  const lean = opts.lean ?? 20, pivot = opts.pivot ?? true;
  const p = rotate(S(), 70, [...UPPER, L.lHip, L.rHip]);
  const a = (lean * Math.PI) / 180;
  // lean the upper body backward (−Z) about the hips
  UPPER.forEach((i) => {
    const q = p[i], h = -q.y;
    p[i] = v(q.x, -h * Math.cos(a), q.z - h * Math.sin(a));
  });
  set(p, {
    [L.rKnee]: v(-0.05, -0.1, 0.5), [L.rAnkle]: v(0.45, -0.25, 0.7), [L.rHeel]: v(0.45, -0.3, 0.65), [L.rFoot]: v(0.6, -0.2, 0.75),
    [L.rElbow]: v(-0.45, -0.6, -0.3), [L.rWrist]: v(-0.55, -0.3, -0.45),
  });
  if (pivot) set(p, { [L.lHeel]: v(0.2, 1.05, 0.45), [L.lFoot]: v(0.42, 1.05, 0.28) });
  return p;
}
function roundhouseChamber(): Pose {
  const p = rotate(S(), 35, [...UPPER, L.lHip, L.rHip]);
  return set(p, { [L.rKnee]: v(-0.1, 0.1, 0.3), [L.rAnkle]: v(-0.15, 0.5, -0.05), [L.rHeel]: v(-0.15, 0.5, -0.1), [L.rFoot]: v(-0.1, 0.55, 0.05) });
}
function teepChamber(): Pose {
  return set(S(), { [L.lKnee]: v(0.15, -0.2, 0.45), [L.lAnkle]: v(0.15, 0.25, 0.55), [L.lHeel]: v(0.15, 0.3, 0.5), [L.lFoot]: v(0.15, 0.3, 0.7) });
}
function teepPeak(push = true): Pose {
  const p = S();
  if (push) {
    shift(p, v(0, 0, 0.35), [...UPPER, L.lHip, L.rHip]);
    shift(p, v(0, 0, -0.1), UPPER); // slight counter-lean
  }
  const hz = push ? 0.4 : 0.05;
  return set(p, { [L.lKnee]: v(0.15, -0.15, hz + 0.35), [L.lAnkle]: v(0.15, -0.1, hz + 0.7), [L.lHeel]: v(0.15, -0.05, hz + 0.68), [L.lFoot]: v(0.15, -0.2, hz + 0.75) });
}
function slipPeak(): Pose {
  const p = shift(S(), v(0.42, 0, 0), UPPER);
  return dip(p, 0.06);
}
function pointPose(side: 'left' | 'right'): Pose {
  const s = side === 'left' ? 1 : -1;
  const p = standing();
  const sh = side === 'left' ? L.lShoulder : L.rShoulder, el = side === 'left' ? L.lElbow : L.rElbow, wr = side === 'left' ? L.lWrist : L.rWrist;
  return set(p, { [el]: v(s * 0.6, p[sh].y - 0.15, 0.05), [wr]: v(s * 1.0, p[sh].y - 0.3, 0.1) });
}
function squatPose(): Pose {
  const p = standing();
  shift(p, v(0, 0.6, -0.25), [...UPPER, L.lHip, L.rHip]);
  shift(p, v(0, 0, 0.3), UPPER);
  return set(p, { [L.lKnee]: v(0.25, 0.45, 0.35), [L.rKnee]: v(-0.25, 0.45, 0.35), [L.lWrist]: v(0.05, -0.1, 0.35), [L.rWrist]: v(-0.05, -0.1, 0.35) });
}
function hamstringPose(): Pose {
  const p = standing();
  UPPER.forEach((i) => { const q = p[i]; p[i] = v(q.x, 0, -q.y); }); // hinge 90°: up becomes forward
  return set(p, { [L.lWrist]: v(0.2, 0.6, 0.6), [L.rWrist]: v(-0.2, 0.6, 0.6) });
}
function quadPose(): Pose {
  const p = standing();
  return set(p, { [L.rKnee]: v(-0.15, 0.5, -0.05), [L.rAnkle]: v(-0.15, 0.1, -0.3), [L.rHeel]: v(-0.15, 0.05, -0.25), [L.rFoot]: v(-0.15, 0.1, -0.45), [L.rWrist]: v(-0.2, 0.1, -0.3) });
}
function cossackPose(): Pose {
  const p = standing();
  shift(p, v(0.25, 0.45, 0), [...UPPER, L.lHip, L.rHip]);
  return set(p, {
    [L.lKnee]: v(0.75, 0.5, 0.25), [L.lAnkle]: v(0.65, 1.0, 0), [L.lHeel]: v(0.65, 1.05, -0.07), [L.lFoot]: v(0.68, 1.05, 0.15),
    [L.rKnee]: v(-0.3, 0.75, 0), [L.rAnkle]: v(-0.75, 1.0, 0), [L.rHeel]: v(-0.75, 1.05, -0.07), [L.rFoot]: v(-0.77, 1.0, 0.12),
  });
}

/** Both arms straight overhead. */
function reachPose(): Pose {
  const p = standing();
  return set(p, { [L.lElbow]: v(0.2, -1.55, 0.02), [L.lWrist]: v(0.12, -2.0, 0.04), [L.rElbow]: v(-0.2, -1.55, 0.02), [L.rWrist]: v(-0.12, -2.0, 0.04) });
}
/** Left arm pulled across the chest toward the right shoulder (mirror for the right arm). */
function shoulderPose(): Pose {
  const p = standing();
  return set(p, { [L.lElbow]: v(-0.05, -0.85, 0.3), [L.lWrist]: v(-0.45, -0.95, 0.2), [L.rElbow]: v(-0.2, -0.8, 0.2), [L.rWrist]: v(-0.05, -0.85, 0.32) });
}
/** Upper body tilted toward the player's left, right arm overhead (mirror for the right). */
function sideBendPose(): Pose {
  const p = standing();
  const a = (25 * Math.PI) / 180;
  UPPER.forEach((i) => { const q = p[i], hgt = -q.y; p[i] = v(q.x * Math.cos(a) + hgt * Math.sin(a), -(hgt * Math.cos(a) - q.x * Math.sin(a)), q.z); });
  return set(p, { [L.rElbow]: v(0.05, -1.6, 0), [L.rWrist]: v(0.35, -1.9, 0) });
}
/** Running-style arm pump in place: wrists alternate between hip and shoulder height. */
function armPump(cadence: number, seconds: number): Key[] {
  const k: Key[] = [];
  const stepT = 60 / cadence;
  const base = () => set(standing(), { [L.lElbow]: v(0.27, -0.6, 0.1), [L.lWrist]: v(0.25, -0.65, 0.35), [L.rElbow]: v(-0.27, -0.6, 0.1), [L.rWrist]: v(-0.25, -0.65, 0.35) });
  for (let i = 0, t = 0; t <= seconds; i++, t += stepT) {
    const up = base();
    const [el, wr] = i % 2 === 0 ? [L.lElbow, L.lWrist] : [L.rElbow, L.rWrist];
    shift(up, v(0, -0.15, 0.1), [el]); shift(up, v(0, -0.45, 0.05), [wr]);
    const down = base();
    const [el2, wr2] = i % 2 === 0 ? [L.rElbow, L.rWrist] : [L.lElbow, L.lWrist];
    shift(down, v(0, 0.15, -0.15), [el2]); shift(down, v(0, 0.35, -0.2), [wr2]);
    for (const j of [el2, wr2]) up[j] = down[j];
    k.push({ at: t, pose: base() }, { at: t + stepT * 0.5, pose: fillDerived(up) });
  }
  k.push({ at: seconds, pose: base() });
  return k;
}

function gait(cadence: number, seconds: number, lift: number): Key[] {
  const k: Key[] = [];
  const stepT = 60 / cadence;
  for (let i = 0, t = 0; t <= seconds; i++, t += stepT) {
    const up = standing();
    const [kn, an, he, fo] = i % 2 === 0 ? [L.lKnee, L.lAnkle, L.lHeel, L.lFoot] : [L.rKnee, L.rAnkle, L.rHeel, L.rFoot];
    shift(up, v(0, -lift, 0.12), [kn]); shift(up, v(0, -lift, 0), [an, he, fo]);
    k.push({ at: t, pose: standing() }, { at: t + stepT * 0.5, pose: up });
  }
  k.push({ at: seconds, pose: standing() });
  return k;
}

function hold(pose: Pose, seconds: number): Key[] {
  return [{ at: 0, pose: standing() }, { at: 1, pose }, { at: 1 + seconds, pose }, { at: 2 + seconds, pose: standing() }];
}

function keys(seq: SynthSeq, o: SynthOpts): Key[] {
  switch (seq) {
    case 'stance': return [{ at: 0, pose: S() }, { at: o.seconds ?? 3, pose: S() }];
    case 'empty': return [{ at: 0, pose: S() }, { at: o.seconds ?? 1, pose: S() }];
    case 'walk': return gait(100, o.seconds ?? 4, 0.25);
    case 'jog': return gait(150, o.seconds ?? 4, 0.35);
    case 'jab': return shaped(seq, jabPeak());
    case 'guard-drop-jab': return shaped(seq, jabPeak(true));
    case 'cross': return shaped(seq, crossPeak());
    case 'hook': return shaped(seq, hookPeak(), hookMid());
    case 'uppercut': return shaped(seq, uppercutPeak(), uppercutLow());
    case 'roundhouse': return shaped(seq, roundhousePeak(), roundhouseChamber());
    case 'lean-back-roundhouse': return shaped(seq, roundhousePeak({ lean: 50 }), roundhouseChamber());
    case 'no-pivot-roundhouse': return shaped(seq, roundhousePeak({ pivot: false }), roundhouseChamber());
    case 'teep': return shaped(seq, teepPeak(), teepChamber());
    case 'lift-teep': return shaped(seq, teepPeak(false), teepChamber());
    case 'slip': return shaped(seq, slipPeak());
    case 'point-left':
    case 'point-right': {
      const h = (o.holdMs ?? 1000) / 1000, p = pointPose(seq === 'point-left' ? 'left' : 'right');
      return [{ at: 0, pose: standing() }, { at: 0.4, pose: standing() }, { at: 0.6, pose: p }, { at: 0.6 + h, pose: p }, { at: 0.8 + h, pose: standing() }, { at: 1.4 + h, pose: standing() }];
    }
    case 'squat-hold': return hold(squatPose(), o.seconds ?? 32);
    case 'hamstring-hold': return hold(hamstringPose(), o.seconds ?? 32);
    case 'quad-hold': return hold(quadPose(), o.seconds ?? 22);
    case 'cossack-hold': return hold(cossackPose(), o.seconds ?? 22);
    case 'arm-pump': return armPump(110, o.seconds ?? 4);
    case 'reach-hold': return hold(reachPose(), o.seconds ?? 22);
    case 'shoulder-hold': return hold(shoulderPose(), o.seconds ?? 22);
    case 'side-bend-hold': return hold(sideBendPose(), o.seconds ?? 22);
  }
}

const ease = (u: number) => u * u * (3 - 2 * u);
function sample(k: Key[], t: number): Pose {
  if (t <= k[0].at) return clone(k[0].pose);
  for (let i = 1; i < k.length; i++) {
    if (t <= k[i].at) {
      const a = k[i - 1], b = k[i], u = ease((t - a.at) / Math.max(1e-9, b.at - a.at));
      return a.pose.map((p, j) => v(p.x + (b.pose[j].x - p.x) * u, p.y + (b.pose[j].y - p.y) * u, p.z + (b.pose[j].z - p.z) * u));
    }
  }
  return clone(k[k.length - 1].pose);
}

const SWAP: number[] = (() => {
  const s = Array.from({ length: 33 }, (_, i) => i);
  const pairs = [[1, 4], [2, 5], [3, 6], [7, 8], [9, 10], [11, 12], [13, 14], [15, 16], [17, 18], [19, 20], [21, 22], [23, 24], [25, 26], [27, 28], [29, 30], [31, 32]];
  pairs.forEach(([a, b]) => { s[a] = b; s[b] = a; });
  return s;
})();
function mirror(p: Pose): Pose { return p.map((_, i) => v(-p[SWAP[i]].x, p[SWAP[i]].y, p[SWAP[i]].z)); }

function project(q: Vec3, view: ViewId): Vec3 {
  let x = q.x, z = q.z;
  if (view === 'side') { x = q.z; z = -q.x; }
  if (view === '45') { const r = rotY(q, -45); x = r.x; z = r.z; }
  return v(CX + x * SCALE, CY + q.y * SCALE, z * SCALE);
}

let seed = 7;
const rnd = () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 - 0.5; };

const LEGS = { leftLeg: [L.lKnee, L.lAnkle, L.lHeel, L.lFoot], rightLeg: [L.rKnee, L.rAnkle, L.rHeel, L.rFoot] };

export function synth(seq: SynthSeq, opts: SynthOpts = {}): PoseFrame[] {
  const view = opts.view ?? 'front', fps = opts.fps ?? 30, noise = opts.noise ?? 0, t0 = opts.t0 ?? 0;
  const k = keys(seq, opts);
  const dur = k[k.length - 1].at;
  const n = Math.max(15, Math.round(dur * fps) + 1);
  seed = 7;
  const out: PoseFrame[] = [];
  for (let i = 0; i < n; i++) {
    const t = i / fps;
    let p = sample(k, t);
    if (opts.stance === 'southpaw') p = mirror(p);
    const lm = p.map((q) => {
      const r = project(q, view);
      return noise ? v(r.x + rnd() * 2 * noise * SCALE, r.y + rnd() * 2 * noise * SCALE, r.z) : r;
    });
    const vis: number[] = lm.map(() => (seq === 'empty' ? 0 : 1));
    if (opts.dropLimb) LEGS[opts.dropLimb].forEach((j) => (vis[j] = 0.1));
    if (opts.upperOnly) for (let j = 25; j <= 32; j++) { vis[j] = 0.05; lm[j] = v(lm[j].x, SIM_FRAME.h + 40 + j, lm[j].z); }
    if (opts.flicker) {
      const phase = Math.sin(i * 0.9) + Math.sin(i * 2.3) * 0.6; // wanders across the line several times a second
      for (const j of opts.flicker) {
        vis[j] = 0.5 + phase * 0.25 + rnd() * 0.2;
        if (vis[j] < 0.5) lm[j] = v(lm[j].x + rnd() * 0.8 * SCALE, lm[j].y + rnd() * 0.8 * SCALE, lm[j].z + rnd() * SCALE);
      }
    }
    out.push({ t: t0 + (i * 1000) / fps, view, lm, vis });
  }
  return out;
}
