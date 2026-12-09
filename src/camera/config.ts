import type { ViewId } from '../pose/types';
import type { CheckId } from '../form/types';

/** full = head to feet; upper = head to hips (no legs: no kicks, arm-pump to walk). */
export type BodyMode = 'full' | 'upper';
export type CameraConfig =
  | { mode: 'one'; placement: 'front' | '45'; deviceId: string; wide?: boolean; body?: BodyMode; quality?: TrackingQuality }
  | { mode: 'two'; front: string; side: string; wide?: boolean; body?: BodyMode; quality?: TrackingQuality };
/** standard = MediaPipe full model; high = heavy model (steadier, slower). */
export type TrackingQuality = 'standard' | 'high';
export const bodyOf = (cfg: CameraConfig | null | undefined): BodyMode => cfg?.body ?? 'full';

export type Suit = 'good' | 'weak' | 'none';

const row = (front: Suit, side: Suit, f45: Suit): Record<ViewId, Suit> => ({ front, side, '45': f45 });

/** From the spec's view-suitability table. */
export const VIEW_SUIT: Record<CheckId, Record<ViewId, Suit>> = {
  guard: row('good', 'good', 'good'),
  chin: row('weak', 'good', 'weak'),
  recovery: row('good', 'good', 'good'),
  'punch-extension': row('none', 'good', 'weak'),
  'cross-rotation': row('weak', 'good', 'good'),
  'hook-elbow': row('weak', 'good', 'good'),
  'uppercut-dip': row('good', 'good', 'good'),
  'hip-turnover': row('weak', 'good', 'good'),
  pivot: row('good', 'weak', 'good'),
  'kick-height': row('good', 'good', 'good'),
  'lean-back': row('none', 'good', 'weak'),
  'teep-hip': row('none', 'good', 'weak'),
  'slip-depth': row('good', 'weak', 'good'),
  'slip-hands': row('good', 'good', 'good'),
};

const rank: Record<Suit, number> = { good: 2, weak: 1, none: 0 };

export function configViews(cfg: CameraConfig): ViewId[] {
  return cfg.mode === 'one' ? [cfg.placement] : ['front', 'side'];
}

export function bestView(check: CheckId, cfg: CameraConfig): { view: ViewId; suit: Suit } | null {
  let best: { view: ViewId; suit: Suit } | null = null;
  for (const view of configViews(cfg)) {
    const suit = VIEW_SUIT[check][view];
    if (suit !== 'none' && (!best || rank[suit] > rank[best.suit])) best = { view, suit };
  }
  return best;
}
