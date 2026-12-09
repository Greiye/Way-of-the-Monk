import type { CheckId, CheckResult, MoveId } from '../form/types';
import { MOVE_NAMES } from '../styles/types';
import { COACH_DETAIL, COACH_TEXT, PRIORITY } from './coachText';

export type Attempt = { t: number; move: MoveId; results: CheckResult[]; score: number; window: { t0: number; t1: number } };
export type CoachCall = { kind: 'call' | 'followup' | 'praise' | 'tracking'; move: MoveId; check?: CheckId; text: string };
export type CoachOpts = {
  window: number; failsToCall: number; passesToPraise: number; recheckAfter: number; cooldownMs: number; minGapMs: number;
  /** Results below this confidence are shown in the debrief but never coached live. */
  minConfidence: number;
  /** "I can't see you" call: this many unjudgeable attempts within unclearWindowMs. */
  unclearToCall: number; unclearWindowMs: number;
};
const DEFAULTS: CoachOpts = {
  window: 6, failsToCall: 4, passesToPraise: 3, recheckAfter: 6, cooldownMs: 60000, minGapMs: 10000,
  minConfidence: 0.7, unclearToCall: 3, unclearWindowMs: 20000,
};

type PairState = {
  hist: boolean[]; // true = fail
  vals: number[]; // measured values of recent fails
  phase: 'watching' | 'called' | 'cooldown';
  sinceCall: number; passStreak: number; cooldownUntil: number;
};

const SCORED = new Set(['pass', 'warn', 'fail']);
const median = (a: number[]) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };

/** Mid-session trainer: speaks only about faults that clearly repeat, with what was measured. */
export class LiveCoach {
  private o: CoachOpts;
  private pairs = new Map<string, PairState>();
  private lastCallT = -Infinity;
  private unclear: number[] = [];
  private trackingUntil = -Infinity;

  constructor(opts: Partial<CoachOpts> = {}) { this.o = { ...DEFAULTS, ...opts }; }

  /** An attempt that couldn't be judged (limb out of view, low confidence). */
  onUnclear(t: number, move: MoveId): CoachCall | null {
    this.unclear = [...this.unclear.filter((x) => t - x <= this.o.unclearWindowMs), t];
    if (this.unclear.length < this.o.unclearToCall || t < this.trackingUntil || t - this.lastCallT < this.o.minGapMs) return null;
    this.lastCallT = t; this.trackingUntil = t + this.o.cooldownMs; this.unclear = [];
    return { kind: 'tracking', move, text: "I keep losing sight of you, so I can't judge your form. Step back so your whole body is in the camera view, and add some light in front of you." };
  }

  onAttempt(a: Attempt): CoachCall | null {
    const candidates: { check: CheckId; fails: number; kind: 'call' | 'followup' }[] = [];
    let praise: CoachCall | null = null;
    for (const r of a.results) {
      if (!SCORED.has(r.status) || r.confidence < this.o.minConfidence) continue;
      const key = `${a.move}|${r.id}`;
      const s = this.pairs.get(key) ?? { hist: [], vals: [], phase: 'watching', sinceCall: 0, passStreak: 0, cooldownUntil: 0 };
      this.pairs.set(key, s);
      const fail = r.status === 'fail';
      s.hist = [...s.hist, fail].slice(-this.o.window);
      if (fail && r.value !== undefined) s.vals = [...s.vals, r.value].slice(-this.o.window);
      if (s.phase === 'cooldown' && a.t >= s.cooldownUntil) s.phase = 'watching';
      const fails = s.hist.filter(Boolean).length;
      if (s.phase === 'watching') {
        if (fails >= this.o.failsToCall) candidates.push({ check: r.id, fails, kind: 'call' });
      } else if (s.phase === 'called') {
        s.sinceCall++;
        s.passStreak = fail ? 0 : s.passStreak + 1;
        if (s.passStreak >= this.o.passesToPraise) {
          s.phase = 'watching'; s.hist = []; s.vals = [];
          praise ??= { kind: 'praise', move: a.move, check: r.id, text: `That's it — ${COACH_TEXT[r.id].praise} Keep it.` };
        } else if (s.sinceCall >= this.o.recheckAfter) {
          candidates.push({ check: r.id, fails, kind: 'followup' });
        }
      }
    }
    if (candidates.length && a.t - this.lastCallT >= this.o.minGapMs) {
      candidates.sort((x, y) => PRIORITY[x.check] - PRIORITY[y.check] || y.fails - x.fails);
      const c = candidates[0];
      const s = this.pairs.get(`${a.move}|${c.check}`)!;
      const txt = COACH_TEXT[c.check];
      const detail = s.vals.length && COACH_DETAIL[c.check] ? ` ${COACH_DETAIL[c.check]!(median(s.vals))}` : '';
      this.lastCallT = a.t;
      if (c.kind === 'call') {
        s.phase = 'called'; s.sinceCall = 0; s.passStreak = 0;
        return { kind: 'call', move: a.move, check: c.check, text: `Your ${txt.fault} on the ${MOVE_NAMES[a.move]} — ${c.fails} of your last ${s.hist.length}.${detail} ${txt.fix}` };
      }
      s.phase = 'cooldown'; s.cooldownUntil = a.t + this.o.cooldownMs; s.hist = []; s.vals = [];
      return { kind: 'followup', move: a.move, check: c.check, text: `Still ${txt.fault_short}.${detail} Try this: ${txt.alt_fix}` };
    }
    return praise;
  }
}
