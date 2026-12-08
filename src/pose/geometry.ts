import { L, type PoseFrame, type Vec3 } from './types';

export const sub = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
export const mid = (a: Vec3, b: Vec3): Vec3 => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: (a.z + b.z) / 2 });
export const dist = (a: Vec3, b: Vec3): number => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
export const dist2d = (a: Vec3, b: Vec3): number => Math.hypot(a.x - b.x, a.y - b.y);

/** Angle in degrees at b formed by a-b-c. */
export function angle(a: Vec3, b: Vec3, c: Vec3): number {
  const u = sub(a, b), v = sub(c, b);
  const d = u.x * v.x + u.y * v.y + u.z * v.z;
  const m = Math.hypot(u.x, u.y, u.z) * Math.hypot(v.x, v.y, v.z);
  if (m === 0) return 0;
  return (Math.acos(Math.max(-1, Math.min(1, d / m))) * 180) / Math.PI;
}

export const hipMid = (f: PoseFrame) => mid(f.lm[L.lHip], f.lm[L.rHip]);
export const shoulderMid = (f: PoseFrame) => mid(f.lm[L.lShoulder], f.lm[L.rShoulder]);
export const torsoLength = (f: PoseFrame) => dist2d(hipMid(f), shoulderMid(f));

/** Origin at hip-mid, scaled to torso units. */
export function normalizeFrame(f: PoseFrame, torso: number): PoseFrame {
  const o = hipMid(f);
  return { ...f, lm: f.lm.map((p) => ({ x: (p.x - o.x) / torso, y: (p.y - o.y) / torso, z: (p.z - o.z) / torso })) };
}

/** Torso lean from vertical in degrees (image plane). */
export function torsoAngle(f: PoseFrame): number {
  const d = sub(shoulderMid(f), hipMid(f));
  return (Math.atan2(Math.abs(d.x), -d.y) * 180) / Math.PI;
}

/**
 * Hip-line rotation vs neutral, degrees. Front view: from apparent hip width shrinkage
 * (and z when present); side/45: from hip-line angle in the x-z/x-y plane.
 */
export function hipRotation(f: PoseFrame, neutral: PoseFrame): number {
  const yaw = (p: PoseFrame) => {
    const d = sub(p.lm[L.rHip], p.lm[L.lHip]);
    return (Math.atan2(d.z, d.x) * 180) / Math.PI;
  };
  const w = (p: PoseFrame) => dist2d(p.lm[L.lHip], p.lm[L.rHip]) / Math.max(1e-6, torsoLength(p));
  const fromYaw = Math.abs(yaw(f) - yaw(neutral));
  const ratio = Math.min(1, w(f) / Math.max(1e-6, w(neutral)));
  const fromWidth = Math.abs((Math.acos(ratio) * 180) / Math.PI);
  return Math.max(fromYaw > 180 ? 360 - fromYaw : fromYaw, fromWidth);
}
