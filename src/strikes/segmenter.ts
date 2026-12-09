import { MIN_LANDMARK_VISIBILITY } from '../config/thresholds';
import { dist, hipRotation, normalizeFrame } from '../pose/geometry';
import { L, type Calibration, type PoseFrame, type Vec3, type ViewId } from '../pose/types';

export type Limb = 'lw' | 'rw' | 'la' | 'ra' | 'head';
export type StrikeWindow = {
  t0: number; tPeak: number; t1: number;
  frames: Partial<Record<ViewId, PoseFrame[]>>;
  limb: Limb; lowVis: boolean;
};

const LIMBS: Limb[] = ['lw', 'rw', 'la', 'ra', 'head'];
export const LIMB_LM: Record<Limb, number> = { lw: L.lWrist, rw: L.rWrist, la: L.lAnkle, ra: L.rAnkle, head: L.nose };
const SPEED_TRIGGER: Record<Limb, number> = { lw: 1.8, rw: 1.8, la: 3.0, ra: 3.0, head: 1.2 };
const RETURN: Record<Limb, number> = { lw: 0.2, rw: 0.2, la: 0.25, ra: 0.25, head: 0.15 };
const WEIGHT: Record<Limb, number> = { lw: 1, rw: 1, la: 1, ra: 1, head: 1.3 };
/** Hip turn (degrees) that marks a kick when the kicking leg itself is out of view. */
const KICK_HIP_TURN = 35;
const PRE_MS = 150, MIN_MS = 150, MAX_MS = 1200, BUFFER_MS = 3000;

type Active = { t0: number; tTrig: number; max: Record<Limb, { d: number; t: number }>; ext: Record<'lw' | 'rw', { e: number; t: number }>; frames: number; hidden: Record<'la' | 'ra', number>; hipTurn: number };

/** Detects strike windows on the calibration's view; buffers frames from other views. */
export class StrikeSegmenter {
  private buf: Partial<Record<ViewId, PoseFrame[]>> = {};
  private neutral: Record<Limb, Vec3>;
  private prev: { t: number; pos: Record<Limb, Vec3>; seen: Record<Limb, boolean> } | null = null;
  private active: Active | null = null;

  /** Legs that were visible at calibration (never true in upper-body framing). */
  private legTracked: Record<'la' | 'ra', boolean>;

  constructor(private cal: Calibration) {
    this.legTracked = { la: cal.neutral.vis[L.lAnkle] >= MIN_LANDMARK_VISIBILITY, ra: cal.neutral.vis[L.rAnkle] >= MIN_LANDMARK_VISIBILITY };
    const n = normalizeFrame(cal.neutral, cal.torso);
    this.neutral = Object.fromEntries(LIMBS.map((l) => [l, n.lm[LIMB_LM[l]]])) as Record<Limb, Vec3>;
  }

  push(f: PoseFrame): StrikeWindow | null {
    const list = (this.buf[f.view] ??= []);
    list.push(f);
    while (list.length && f.t - list[0].t > BUFFER_MS) list.shift();
    if (f.view !== this.cal.view) return null;

    const n = normalizeFrame(f, this.cal.torso);
    const pos = Object.fromEntries(LIMBS.map((l) => [l, n.lm[LIMB_LM[l]]])) as Record<Limb, Vec3>;
    const disp = (l: Limb) => dist(pos[l], this.neutral[l]);
    // a limb that is hidden now or was hidden last frame has no trustworthy speed (re-acquired points jump)
    const seen = Object.fromEntries(LIMBS.map((l) => [l, f.vis[LIMB_LM[l]] >= MIN_LANDMARK_VISIBILITY])) as Record<Limb, boolean>;
    const speed = (l: Limb) => (this.prev && seen[l] && this.prev.seen[l] ? (dist(pos[l], this.prev.pos[l]) / Math.max(1, f.t - this.prev.t)) * 1000 : 0);
    const speeds = Object.fromEntries(LIMBS.map((l) => [l, speed(l)])) as Record<Limb, number>;
    this.prev = { t: f.t, pos, seen };

    if (!this.active) {
      if (LIMBS.some((l) => speeds[l] > SPEED_TRIGGER[l])) {
        this.active = { t0: f.t - PRE_MS, tTrig: f.t, max: Object.fromEntries(LIMBS.map((l) => [l, { d: 0, t: f.t }])) as Active['max'], ext: { lw: { e: 0, t: f.t }, rw: { e: 0, t: f.t } }, frames: 0, hidden: { la: 0, ra: 0 }, hipTurn: 0 };
      } else {
        // drift-tolerant neutral while idle and still
        if (LIMBS.every((l) => speeds[l] < 0.3)) LIMBS.forEach((l) => {
          const a = this.neutral[l], b = pos[l];
          this.neutral[l] = { x: a.x + (b.x - a.x) * 0.02, y: a.y + (b.y - a.y) * 0.02, z: a.z + (b.z - a.z) * 0.02 };
        });
        return null;
      }
    }
    const a = this.active;
    a.frames++;
    a.hipTurn = Math.max(a.hipTurn, hipRotation(f, this.cal.neutral));
    for (const l of ['la', 'ra'] as const) if (!seen[l] && this.legTracked[l]) a.hidden[l]++;
    LIMBS.forEach((l) => { if (!seen[l]) return; const d = disp(l); if (d > a.max[l].d) a.max[l] = { d, t: f.t }; });
    // wrist peak = maximum extension from its shoulder (a wind-up can move further from the guard)
    for (const [l, sh] of [['lw', L.lShoulder], ['rw', L.rShoulder]] as const) {
      const e = dist(n.lm[LIMB_LM[l]], n.lm[sh]);
      if (e > a.ext[l].e) a.ext[l] = { e, t: f.t };
    }
    const elapsed = f.t - a.tTrig;
    const returned = LIMBS.every((l) => !seen[l] || (disp(l) < RETURN[l] && speeds[l] < SPEED_TRIGGER[l] / 2));
    if (!((elapsed >= MIN_MS && returned) || elapsed > MAX_MS)) return null;

    this.active = null;
    // wrists are ranked by extension gained (a dropping guard hand moves far but doesn't extend)
    const n0 = normalizeFrame(this.cal.neutral, this.cal.torso);
    const ext0 = { lw: dist(n0.lm[L.lWrist], n0.lm[L.lShoulder]), rw: dist(n0.lm[L.rWrist], n0.lm[L.rShoulder]) };
    const score = (l: Limb) => (l === 'lw' || l === 'rw' ? a.ext[l].e - ext0[l] : a.max[l].d) * WEIGHT[l];
    let limb = LIMBS.reduce((b, l) => (score(l) > score(b) ? l : b), LIMBS[0]);
    // Nothing visible explains the movement but a normally-tracked leg was hidden: a kick left the frame.
    const hiddenLeg = (['la', 'ra'] as const).filter((l) => a.hidden[l] > a.frames * 0.3).sort((x, y) => a.hidden[y] - a.hidden[x])[0];
    const forceLow = !!hiddenLeg && a.hipTurn >= KICK_HIP_TURN && (limb === 'head' || score(limb) < 0.3);
    if (forceLow) limb = hiddenLeg;
    const frames: StrikeWindow['frames'] = {};
    for (const v of Object.keys(this.buf) as ViewId[]) frames[v] = this.buf[v]!.filter((x) => x.t >= a.t0 && x.t <= f.t);
    const prim = frames[this.cal.view]!;
    const low = prim.filter((x) => x.vis[LIMB_LM[limb]] < MIN_LANDMARK_VISIBILITY).length;
    const tPeak = limb === 'lw' || limb === 'rw' ? a.ext[limb].t : a.max[limb].t;
    return { t0: a.t0, tPeak, t1: f.t, frames, limb, lowVis: forceLow || low > prim.length * 0.3 };
  }
}
