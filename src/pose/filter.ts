import type { PoseFrame } from './types';

class LowPass {
  private y: number | null = null;
  filter(x: number, a: number): number {
    this.y = this.y === null ? x : a * x + (1 - a) * this.y;
    return this.y;
  }
  last() { return this.y; }
}

const alpha = (cutoff: number, dt: number) => {
  const tau = 1 / (2 * Math.PI * cutoff);
  return 1 / (1 + tau / dt);
};

/** One Euro filter (Casiez et al. 2012). */
export class OneEuroFilter {
  private x = new LowPass();
  private dx = new LowPass();
  private tPrev: number | null = null;
  constructor(private minCutoff = 1.0, private beta = 0.007, private dCutoff = 1.0) {}
  filter(v: number, tSec: number): number {
    if (this.tPrev === null) { this.tPrev = tSec; this.dx.filter(0, 1); return this.x.filter(v, 1); }
    const dt = Math.max(1e-6, tSec - this.tPrev);
    this.tPrev = tSec;
    const prev = this.x.last() ?? v;
    const edx = this.dx.filter((v - prev) / dt, alpha(this.dCutoff, dt));
    const cutoff = this.minCutoff + this.beta * Math.abs(edx);
    return this.x.filter(v, alpha(cutoff, dt));
  }
}

export type FrameFilters = OneEuroFilter[];
export const makeFrameFilters = (minCutoff = 1.5, beta = 0.3): FrameFilters =>
  Array.from({ length: 33 * 3 }, () => new OneEuroFilter(minCutoff, beta));

export function smoothFrame(filters: FrameFilters, f: PoseFrame): PoseFrame {
  const s = f.t / 1000;
  return {
    ...f,
    lm: f.lm.map((p, i) => ({
      x: filters[i * 3].filter(p.x, s), y: filters[i * 3 + 1].filter(p.y, s), z: filters[i * 3 + 2].filter(p.z, s),
    })),
  };
}
