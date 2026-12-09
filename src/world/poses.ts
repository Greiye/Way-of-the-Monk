import { L, type PoseFrame, type Vec3 } from '../pose/types';

const v = (x: number, y: number, z: number): Vec3 => ({ x, y, z });
type Joints = Partial<Record<number, Vec3>>;

function frame(j: Joints): PoseFrame {
  const lm = Array.from({ length: 33 }, () => v(0, 0, 0));
  for (const k in j) lm[+k] = j[k]!;
  return { t: 0, view: 'front', lm, vis: lm.map(() => 1) };
}

/** Normalized orthodox guard (torso units, hip-mid origin, z toward camera). */
export function guardPose(): PoseFrame {
  return frame({
    [L.nose]: v(0, -1.3, 0.1), [L.lShoulder]: v(0.22, -1, 0.05), [L.rShoulder]: v(-0.22, -1, -0.05),
    [L.lElbow]: v(0.25, -0.7, 0.25), [L.lWrist]: v(0.15, -1.15, 0.35), [L.rElbow]: v(-0.25, -0.7, 0.15), [L.rWrist]: v(-0.12, -1.15, 0.25),
    [L.lHip]: v(0.15, 0, 0.05), [L.rHip]: v(-0.15, 0, -0.05),
    [L.lKnee]: v(0.2, 0.5, 0.3), [L.lAnkle]: v(0.2, 1.0, 0.35), [L.lFoot]: v(0.2, 1.05, 0.5),
    [L.rKnee]: v(-0.2, 0.5, -0.25), [L.rAnkle]: v(-0.2, 1.0, -0.35), [L.rFoot]: v(-0.25, 1.05, -0.22),
  });
}

/** Opponent winding up a rear straight. */
export function telegraphPose(): PoseFrame {
  const f = guardPose();
  f.lm[L.rElbow] = v(-0.4, -0.85, -0.25); f.lm[L.rWrist] = v(-0.35, -1.1, -0.35);
  return f;
}

/** Opponent's punch landing (rear straight extended toward the player). */
export function attackPose(): PoseFrame {
  const f = guardPose();
  f.lm[L.rElbow] = v(-0.12, -1.03, 0.5); f.lm[L.rWrist] = v(-0.04, -1.06, 0.95);
  return f;
}

export function lerpPose(a: PoseFrame, b: PoseFrame, u: number): PoseFrame {
  return { ...a, lm: a.lm.map((p, i) => v(p.x + (b.lm[i].x - p.x) * u, p.y + (b.lm[i].y - p.y) * u, p.z + (b.lm[i].z - p.z) * u)) };
}

const LEGS = [L.lKnee, L.rKnee, L.lAnkle, L.rAnkle, L.lHeel, L.rHeel, L.lFoot, L.rFoot];

/** Upper-body mode: the legs aren't tracked, so give the avatar a steady fighting stance below the hips. */
export function withStandingLegs(f: PoseFrame): PoseFrame {
  const g = guardPose();
  g.lm[L.lHeel] = v(g.lm[L.lAnkle].x, g.lm[L.lAnkle].y + 0.05, g.lm[L.lAnkle].z - 0.07);
  g.lm[L.rHeel] = v(g.lm[L.rAnkle].x, g.lm[L.rAnkle].y + 0.05, g.lm[L.rAnkle].z - 0.07);
  const lm = f.lm.slice(), vis = f.vis.slice();
  for (const i of LEGS) { lm[i] = g.lm[i]; vis[i] = 1; }
  return { ...f, lm, vis };
}
