import { MIN_LANDMARK_VISIBILITY } from '../config/thresholds';
import { L, type PoseFrame } from '../pose/types';
import type { BodyMode } from './config';

export type FramingIssue = 'nobody' | 'feet' | 'head' | 'side';
export type Framing = { ok: boolean; issue: FramingIssue | null; message: string };

/** Fraction of the image kept clear at each edge. */
const MARGIN = 0.03;
const UPPER_BODY = [L.nose, L.lShoulder, L.rShoulder, L.lElbow, L.rElbow, L.lWrist, L.rWrist, L.lHip, L.rHip];
const BODY: Record<BodyMode, number[]> = { upper: UPPER_BODY, full: [...UPPER_BODY, L.lKnee, L.rKnee, L.lAnkle, L.rAnkle] };

/** Is the whole body inside the camera image? Directions are from the player's point of view. */
export function framingStatus(f: PoseFrame | null, w: number, h: number, body: BodyMode = 'full'): Framing {
  const bad = (issue: FramingIssue, message: string): Framing => ({ ok: false, issue, message });
  if (!f) return bad('nobody', "Can't see you — step into view.");
  const seen = (i: number) => f.vis[i] >= MIN_LANDMARK_VISIBILITY;
  const mx = w * MARGIN, my = h * MARGIN;
  const pts = BODY[body].filter(seen).map((i) => f.lm[i]);
  if (!pts.length) return bad('nobody', "Can't see you — step into view.");
  const minX = Math.min(...pts.map((p) => p.x)), maxX = Math.max(...pts.map((p) => p.x));
  // image x grows toward the player's left (camera is not mirrored)
  if (minX < mx) return bad('side', 'Move a step to your left.');
  if (maxX > w - mx) return bad('side', 'Move a step to your right.');
  if (body === 'upper') {
    const hips = [L.lHip, L.rHip];
    if (!hips.every(seen) || hips.some((i) => f.lm[i].y > h - my)) return bad('feet', 'Step back — your hips should be in view.');
  } else {
    const feet = [L.lAnkle, L.rAnkle];
    if (!feet.every(seen) || feet.some((i) => f.lm[i].y > h - my)) return bad('feet', 'Step back — your feet are out of view.');
  }
  if (!seen(L.nose) || f.lm[L.nose].y < my * 2) return bad('head', 'Step back or tilt the camera — your head is cut off.');
  return { ok: true, issue: null, message: '' };
}
