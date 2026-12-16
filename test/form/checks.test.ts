import { CHECKS, CHECK_BY_ID, KICKS, checksFor, grade } from '../../src/form/checks';
import * as T from '../../src/config/thresholds';
import type { MoveId } from '../../src/form/types';

const MOVES: MoveId[] = ['jab', 'cross', 'hook', 'uppercut', 'roundhouse', 'teep', 'slip'];

describe('grade', () => {
  it('passes at the threshold, either direction', () => {
    expect(grade(160, 160, true).status).toBe('pass');
    expect(grade(800, 800, false).status).toBe('pass');
  });

  it('warns inside the band and fails outside it (higher is better)', () => {
    // band = 10% of 160 = 16
    expect(grade(150, 160, true).status).toBe('warn');
    expect(grade(144, 160, true).status).toBe('warn');
    expect(grade(143.9, 160, true).status).toBe('fail');
  });

  it('warns inside the band and fails outside it (lower is better)', () => {
    // band = 10% of 800 = 80
    expect(grade(850, 800, false).status).toBe('warn');
    expect(grade(880, 800, false).status).toBe('warn');
    expect(grade(880.1, 800, false).status).toBe('fail');
  });

  it('uses a minimum band of 0.05 for thresholds near zero', () => {
    expect(grade(-0.04, 0, true).status).toBe('warn');
    expect(grade(-0.06, 0, true).status).toBe('fail');
    expect(grade(0.04, 0, false).status).toBe('warn');
  });

  it('uses the magnitude of a negative threshold for the band', () => {
    // CHIN_MIN_NOSE_BELOW_EARS = -0.05; band = max(0.05, 0.005) = 0.05
    expect(grade(-0.09, T.CHIN_MIN_NOSE_BELOW_EARS, true).status).toBe('warn');
    expect(grade(-0.11, T.CHIN_MIN_NOSE_BELOW_EARS, true).status).toBe('fail');
  });

  it('returns the measured value and the confidence', () => {
    expect(grade(3, 2, true)).toEqual({ status: 'pass', confidence: 0.9, value: 3 });
    expect(grade(3, 2, true, 0.4).confidence).toBe(0.4);
  });
});

describe('check catalogue', () => {
  it('has unique ids and CHECK_BY_ID finds each one', () => {
    const ids = CHECKS.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const c of CHECKS) expect(CHECK_BY_ID[c.id]).toBe(c);
  });

  it('every move has a guard-style check, recovery and at least two checks', () => {
    for (const m of MOVES) {
      const ids = checksFor(m).map((c) => c.id);
      expect(ids.length).toBeGreaterThanOrEqual(2);
      expect(ids).toContain('recovery');
      expect(ids.includes('guard') || ids.includes('slip-hands')).toBe(true);
    }
  });

  it('checksFor only returns checks that list the move', () => {
    for (const m of MOVES) for (const c of checksFor(m)) expect(c.moves).toContain(m);
  });

  it('every check has a cue and only names known moves', () => {
    for (const c of CHECKS) {
      expect(c.cue.length).toBeGreaterThan(0);
      for (const m of c.moves) expect(MOVES).toContain(m);
    }
  });

  it('leg checks are flagged needsLegs, so upper-body mode can skip them', () => {
    for (const id of ['uppercut-dip', 'pivot', 'kick-height', 'teep-hip'] as const) expect(CHECK_BY_ID[id].needsLegs).toBe(true);
    for (const id of ['guard', 'chin', 'recovery', 'punch-extension', 'slip-depth'] as const) expect(CHECK_BY_ID[id].needsLegs).toBeFalsy();
  });

  it('the kicks are the roundhouse and the teep', () => {
    expect([...KICKS].sort()).toEqual(['roundhouse', 'teep']);
  });

  it('recovery is graded on the time from peak to the end of the strike', () => {
    const run = CHECK_BY_ID.recovery.run;
    const ctx = (tPeak: number, t1: number) => ({ cal: undefined as never, tPeak, t1, side: 'lead' as const, move: 'jab' as const });
    expect(run([], ctx(1000, 1500)).status).toBe('pass');
    expect(run([], ctx(1000, 1000 + T.RECOVERY_MAX_MS)).status).toBe('pass');
    expect(run([], ctx(1000, 1000 + T.RECOVERY_MAX_MS + 50)).status).toBe('warn');
    expect(run([], ctx(1000, 3000)).status).toBe('fail');
    expect(run([], ctx(1000, 1500)).value).toBe(500);
  });
});
