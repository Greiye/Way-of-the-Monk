import { MIN_LANDMARK_VISIBILITY } from '../config/thresholds';
import { L, type PoseFrame } from '../pose/types';

export type Presence = 'ok' | 'nobody' | 'multiple';
export const PRESENCE_MESSAGES: Record<Exclude<Presence, 'ok'>, string> = {
  nobody: "I can't see you — step into view.",
  multiple: 'I see more than one person — training paused.',
};

export function presenceState(poseCount: number, frame: PoseFrame | null): Presence {
  if (poseCount > 1) return 'multiple';
  if (poseCount === 0 || !frame) return 'nobody';
  const core = [L.lShoulder, L.rShoulder, L.lHip, L.rHip];
  return core.every((i) => frame.vis[i] >= MIN_LANDMARK_VISIBILITY) ? 'ok' : 'nobody';
}
