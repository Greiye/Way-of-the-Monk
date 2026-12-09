import { ARM_PUMP_MIN_LIFT, JOG_MIN_CADENCE_SPM, STEP_MIN_KNEE_LIFT } from '../config/thresholds';
import { L, type PoseFrame } from '../pose/types';

export type Gait = 'idle' | 'walk' | 'jog';
export type StepState = { steps: number; cadence: number; gait: Gait };

const KICK_LIFT = 0.75;
const PAIR_WINDOW_MS = 1500;
const IDLE_MS = 1500;
const CADENCE_WINDOW_MS = 4000;

/**
 * Counts in-place steps from alternating knee lifts (normalized frames).
 * A lone lift (e.g. a kick) is never counted: a lift only counts once the
 * other knee follows within 1.5 s.
 */
export type StepSignal = { signal(f: PoseFrame): number; minLift: number; kickLift: number };

const KNEES: StepSignal = { signal: (f) => f.lm[L.rKnee].y - f.lm[L.lKnee].y, minLift: STEP_MIN_KNEE_LIFT, kickLift: KICK_LIFT };

export class StepDetector {
  private side: 'L' | 'R' | null = null;
  private pending: { side: 'L' | 'R'; t: number } | null = null;
  private lastSide: 'L' | 'R' | null = null;
  private lastStepT = -Infinity;
  private kick = false;
  private base = 0;
  private times: number[] = [];
  steps = 0;
  constructor(private sig: StepSignal = KNEES) {}

  update(f: PoseFrame): StepState {
    const { minLift, kickLift } = this.sig, release = minLift / 2;
    const raw = this.sig.signal(f); // > 0: left side higher
    const d = raw - this.base;
    if (Math.abs(d) > kickLift) this.kick = true;
    if (this.side === null) {
      if (Math.abs(d) < release) { this.base += (raw - this.base) * 0.02; this.kick = false; }
      if (d > minLift) this.side = 'L';
      else if (d < -minLift) this.side = 'R';
    } else if (Math.abs(d) < release) {
      if (!this.kick) this.onLift(this.side, f.t);
      this.side = null;
      this.kick = false;
    }
    const t = f.t;
    this.times = this.times.filter((x) => t - x <= CADENCE_WINDOW_MS);
    let cadence = 0;
    if (this.times.length >= 2) cadence = ((this.times.length - 1) / (this.times[this.times.length - 1] - this.times[0])) * 60000;
    const gait: Gait = t - this.lastStepT > IDLE_MS ? 'idle' : cadence >= JOG_MIN_CADENCE_SPM ? 'jog' : 'walk';
    return { steps: this.steps, cadence: gait === 'idle' ? 0 : cadence, gait };
  }

  private onLift(side: 'L' | 'R', t: number) {
    if (this.lastSide && this.lastSide !== side && t - this.lastStepT <= PAIR_WINDOW_MS) {
      this.count(t);
    } else if (this.pending && this.pending.side !== side && t - this.pending.t <= PAIR_WINDOW_MS) {
      this.count(this.pending.t); this.count(t);
    } else {
      this.pending = { side, t };
      this.lastSide = null;
      return;
    }
    this.pending = null;
    this.lastSide = side;
  }

  private count(t: number) { this.steps++; this.lastStepT = t; this.times.push(t); }
}

/** Upper-body mode: running-style arm pumps (alternating wrist lifts) count as steps. */
export class ArmSwingDetector extends StepDetector {
  constructor() { super({ signal: (f) => f.lm[L.rWrist].y - f.lm[L.lWrist].y, minLift: ARM_PUMP_MIN_LIFT, kickLift: Infinity }); }
}
