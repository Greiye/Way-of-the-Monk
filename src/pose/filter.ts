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

/** Per-landmark smoothing state for one camera. */
export type FrameFilters = { pos: OneEuroFilter[]; vis: (number | null)[]; on: boolean[]; held: (PoseFrame['lm'][number] | null)[]; lastT: number | null };

// Tuned for image-pixel coordinates (~640 px wide): beta is per px/s, so webcam jitter
// (~100–200 px/s) keeps the cutoff low and strikes (>2000 px/s) open it up.
const XY = { minCutoff: 1.0, beta: 0.02 };
const Z = { minCutoff: 0.5, beta: 0.01 }; // MediaPipe depth is the noisiest axis
const VIS_ON = 0.6, VIS_OFF = 0.4, VIS_TAU_MS = 150;
/** Below this raw visibility MediaPipe is guessing: keep the last trusted position. */
const TRUST = 0.5;

const newPos = (i: number) => (i % 3 === 2 ? new OneEuroFilter(Z.minCutoff, Z.beta) : new OneEuroFilter(XY.minCutoff, XY.beta));
export const makeFrameFilters = (): FrameFilters => ({
  pos: Array.from({ length: 33 * 3 }, (_, i) => newPos(i)),
  vis: Array(33).fill(null), on: Array(33).fill(false), held: Array(33).fill(null), lastT: null,
});

/**
 * Smooths one frame: One-Euro on positions, low-pass + hysteresis on visibility, and
 * untrusted landmarks are held where they were last seen instead of following MediaPipe's guesses.
 * Output visibility is >= 0.55 while a landmark is "on" and <= 0.45 while "off", so 0.5 checks are stable.
 */
export function smoothFrame(st: FrameFilters, f: PoseFrame): PoseFrame {
  const s = f.t / 1000;
  const dt = st.lastT === null ? 1000 : Math.max(1, f.t - st.lastT);
  st.lastT = f.t;
  const a = 1 - Math.exp(-dt / VIS_TAU_MS);
  const lm = f.lm.slice(), vis = f.vis.slice();
  for (let i = 0; i < f.lm.length; i++) {
    const raw = f.vis[i] ?? 0;
    const v = st.vis[i] === null ? raw : st.vis[i]! + (raw - st.vis[i]!) * a;
    st.vis[i] = v;
    const wasOn = st.on[i];
    if (!wasOn && v >= VIS_ON) st.on[i] = true;
    else if (wasOn && v <= VIS_OFF) st.on[i] = false;
    if (raw >= TRUST || st.held[i] === null) {
      if (!wasOn && st.on[i] && st.held[i] !== null) for (let k = 0; k < 3; k++) st.pos[i * 3 + k] = newPos(i * 3 + k); // re-acquired: start fresh
      const p = f.lm[i];
      st.held[i] = { x: st.pos[i * 3].filter(p.x, s), y: st.pos[i * 3 + 1].filter(p.y, s), z: st.pos[i * 3 + 2].filter(p.z, s) };
    }
    lm[i] = st.held[i]!;
    vis[i] = st.on[i] ? Math.max(v, 0.55) : Math.min(v, 0.45);
  }
  return { ...f, lm, vis };
}
