import type { CameraConfig } from '../camera/config';
import { evaluateStrike, type StrikeEvaluation } from '../form/evaluate';
import type { Calibration, PoseFrame, ViewId } from '../pose/types';
import { classifyStrike } from '../strikes/classify';
import { StrikeSegmenter } from '../strikes/segmenter';
import type { StylePack } from '../styles/types';
import { LiveCoach, type Attempt, type CoachCall } from './coach';
import { buildDebrief, type Debrief } from './debrief';
import type { CoachingMode, DebriefSummary } from './progress';

export type PipelineEvent = { attempt: Attempt; evaluation: StrikeEvaluation; call?: CoachCall };
export type PipelineOpts = { cfg: CameraConfig; cals: Partial<Record<ViewId, Calibration>>; style: StylePack; coaching: CoachingMode };

export const primaryView = (cfg: CameraConfig): ViewId => (cfg.mode === 'one' ? cfg.placement : 'front');

/** Raw frames in → scored attempts (and live-coach calls) out. */
export class TrainingPipeline {
  readonly attempts: Attempt[] = [];
  private seg: StrikeSegmenter;
  private coach: LiveCoach | null;

  constructor(private o: PipelineOpts) {
    const cal = o.cals[primaryView(o.cfg)];
    if (!cal) throw new Error('Primary camera is not calibrated');
    this.seg = new StrikeSegmenter(cal);
    this.coach = o.coaching === 'live' ? new LiveCoach() : null;
  }

  push(f: PoseFrame): PipelineEvent[] {
    const w = this.seg.push(f);
    if (!w) return [];
    const cal = this.o.cals[primaryView(this.o.cfg)]!;
    const c = classifyStrike(w, cal);
    if (!c || !this.o.style.moves.includes(c.move)) return [];
    const evaluation = evaluateStrike(w, c.move, this.o.cfg, this.o.cals);
    const attempt: Attempt = { t: w.tPeak, move: c.move, results: evaluation.results, score: evaluation.score, window: { t0: w.t0, t1: w.t1 } };
    this.attempts.push(attempt);
    const call = this.coach?.onAttempt(attempt) ?? undefined;
    return [{ attempt, evaluation, ...(call ? { call } : {}) }];
  }

  debrief(prev?: DebriefSummary, date?: string): Debrief { return buildDebrief(this.attempts, prev, date); }
}
