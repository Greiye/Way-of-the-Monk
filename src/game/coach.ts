import type { CheckId, CheckResult, MoveId } from '../form/types';
import { MOVE_NAMES } from '../styles/types';
import { COACH_TEXT, PRIORITY } from './coachText';

export type Attempt = { t: number; move: MoveId; results: CheckResult[]; score: number; window: { t0: number; t1: number } };
export type CoachCall = { kind: 'call' | 'followup' | 'praise'; move: MoveId; check: CheckId; text: string };
export type CoachOpts = { window: number; failsToCall: number; passesToPraise: number; recheckAfter: number; cooldownMs: number; minGapMs: number };
const DEFAULTS: CoachOpts = { window: 5, failsToCall: 3, passesToPraise: 3, recheckAfter: 5, cooldownMs: 60000, minGapMs: 8000 };

type PairState = {
  hist: boolean[]; // true = fail
  phase: 'watching' | 'called' | 'cooldown';
  sinceCall: number; passStreak: number; cooldownUntil: number;
};

const SCORED = new Set(['pass', 'warn', 'fail']);

/** Mid-session trainer: speaks only about faults that repeat. */
export class LiveCoach {
  private o: CoachOpts;
  private pairs = new Map<string, PairState>();
  private lastCallT = -Infinity;

  constructor(opts: Partial<CoachOpts> = {}) { this.o = { ...DEFAULTS, ...opts }; }

  onAttempt(a: Attempt): CoachCall | null {
    const candidates: { check: CheckId; fails: number; kind: 'call' | 'followup' }[] = [];
    let praise: CoachCall | null = null;
    for (const r of a.results) {
      if (!SCORED.has(r.status)) continue;
      const key = `${a.move}|${r.id}`;
      const s = this.pairs.get(key) ?? { hist: [], phase: 'watching', sinceCall: 0, passStreak: 0, cooldownUntil: 0 };
      this.pairs.set(key, s);
      const fail = r.status === 'fail';
      s.hist = [...s.hist, fail].slice(-this.o.window);
      if (s.phase === 'cooldown' && a.t >= s.cooldownUntil) s.phase = 'watching';
      const fails = s.hist.filter(Boolean).length;
      if (s.phase === 'watching') {
        if (fails >= this.o.failsToCall) candidates.push({ check: r.id, fails, kind: 'call' });
      } else if (s.phase === 'called') {
        s.sinceCall++;
        s.passStreak = fail ? 0 : s.passStreak + 1;
        if (s.passStreak >= this.o.passesToPraise) {
          s.phase = 'watching'; s.hist = [];
          praise ??= { kind: 'praise', move: a.move, check: r.id, text: "That's it. Keep it." };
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
      this.lastCallT = a.t;
      if (c.kind === 'call') {
        s.phase = 'called'; s.sinceCall = 0; s.passStreak = 0;
        return { kind: 'call', move: a.move, check: c.check, text: `Your ${txt.fault} on the ${MOVE_NAMES[a.move]}. ${txt.fix}` };
      }
      s.phase = 'cooldown'; s.cooldownUntil = a.t + this.o.cooldownMs; s.hist = [];
      return { kind: 'followup', move: a.move, check: c.check, text: `Still ${txt.fault_short}. Try this: ${txt.alt_fix}` };
    }
    return praise;
  }
}
