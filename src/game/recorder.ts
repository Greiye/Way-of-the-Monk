import type { PoseFrame, ViewId } from '../pose/types';

/** Time-bounded buffer of raw skeleton frames (all views). */
export class SkeletonRecorder {
  private frames: PoseFrame[] = [];
  constructor(private maxSeconds = 120) {}
  push(f: PoseFrame): void {
    this.frames.push(f);
    const cut = f.t - this.maxSeconds * 1000;
    let i = 0;
    while (i < this.frames.length && this.frames[i].t < cut) i++;
    if (i) this.frames.splice(0, i);
  }
  slice(t0: number, t1: number, view?: ViewId): PoseFrame[] {
    return this.frames.filter((f) => f.t >= t0 && f.t <= t1 && (!view || f.view === view));
  }
  size(): number { return this.frames.length; }
}
