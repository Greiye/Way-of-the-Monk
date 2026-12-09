import type { PoseFrame, Calibration } from '../pose/types';

export type MoveId = 'jab' | 'cross' | 'hook' | 'uppercut' | 'roundhouse' | 'teep' | 'slip';
export type Side = 'lead' | 'rear';

export type CheckId =
  | 'guard' | 'chin' | 'recovery' | 'punch-extension' | 'cross-rotation' | 'hook-elbow' | 'uppercut-dip'
  | 'hip-turnover' | 'pivot' | 'kick-height' | 'lean-back' | 'teep-hip' | 'slip-depth' | 'slip-hands';

export type CheckStatus = 'pass' | 'warn' | 'fail' | 'unavailable' | 'uncertain';
export type CheckResult = { id: CheckId; status: CheckStatus; confidence: number; cue?: string; value?: number };

export type CheckContext = { cal: Calibration; tPeak: number; t1: number; side: Side; move: MoveId };
export type FormCheck = {
  id: CheckId;
  moves: MoveId[];
  cue: string;
  /** Reads leg landmarks: unavailable in upper-body mode. */
  needsLegs?: boolean;
  run(frames: PoseFrame[], ctx: CheckContext): { status: 'pass' | 'warn' | 'fail'; confidence: number; value: number };
};
