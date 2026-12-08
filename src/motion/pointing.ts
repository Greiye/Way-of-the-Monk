import { POINT_HOLD_MS, POINT_MIN_LATERAL } from '../config/thresholds';
import { shoulderMid } from '../pose/geometry';
import { L, type PoseFrame } from '../pose/types';

export type PointDir = 'left' | 'right';

/** Player's own left/right arm-raise held for POINT_HOLD_MS, emitted once per hold. Normalized frames. */
export class PointDetector {
  private dir: PointDir | null = null;
  private since = 0;
  private fired = false;

  update(f: PoseFrame): PointDir | null {
    const sm = shoulderMid(f);
    let now: PointDir | null = null;
    for (const w of [L.lWrist, L.rWrist]) {
      const p = f.lm[w];
      if (p.y < sm.y && Math.abs(p.x - sm.x) >= POINT_MIN_LATERAL * (f.view === '45' ? Math.SQRT1_2 : 1)) now = p.x > sm.x ? 'left' : 'right';
    }
    if (now !== this.dir) { this.dir = now; this.since = f.t; this.fired = false; return null; }
    if (now && !this.fired && f.t - this.since >= POINT_HOLD_MS) { this.fired = true; return now; }
    return null;
  }
}
