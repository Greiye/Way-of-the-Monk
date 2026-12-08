import { awardSteps, awardStrike, defaultProgress, ExamSession, loadProgress, saveProgress, touchStreak, KEY } from '../../src/game/progress';
import { getStyle } from '../../src/styles';

class MemStorage implements Pick<Storage, 'getItem' | 'setItem'> {
  m = new Map<string, string>();
  getItem(k: string) { return this.m.get(k) ?? null; }
  setItem(k: string, v: string) { this.m.set(k, v); }
}

describe('persistence', () => {
  it('round-trips', () => {
    const s = new MemStorage(); const p = defaultProgress(); p.coins = 42;
    saveProgress(p, s);
    expect(loadProgress(s)).toEqual({ progress: p });
  });
  it('fresh storage gives defaults with no warning', () => expect(loadProgress(new MemStorage())).toEqual({ progress: defaultProgress() }));
  it('garbage resets with reset-corrupt', () => {
    const s = new MemStorage(); s.setItem(KEY, '{not json');
    expect(loadProgress(s)).toEqual({ progress: defaultProgress(), warning: 'reset-corrupt' });
  });
  it('old version resets with reset-version', () => {
    const s = new MemStorage(); s.setItem(KEY, JSON.stringify({ version: 0 }));
    expect(loadProgress(s).warning).toBe('reset-version');
  });
  it('wrong shape resets with reset-corrupt', () => {
    const s = new MemStorage(); s.setItem(KEY, JSON.stringify({ version: 1, coins: 'x' }));
    expect(loadProgress(s).warning).toBe('reset-corrupt');
  });
  it('missing history defaults to []', () => {
    const s = new MemStorage(); const p: Record<string, unknown> = { ...defaultProgress() }; delete p.history;
    s.setItem(KEY, JSON.stringify(p));
    expect(loadProgress(s).progress.history).toEqual([]);
  });
});

describe('awards', () => {
  it('strike xp = round(10 * score)', () => { const p = defaultProgress(); awardStrike(p, 'boxing', 0.75); expect(p.xp.boxing).toBe(8); });
  it('steps → coins every 50', () => { const p = defaultProgress(); awardSteps(p, 120); expect(p.coins).toBe(2); expect(p.lifetimeSteps).toBe(120); });
  it('step coins carry the remainder across calls', () => { const p = defaultProgress(); awardSteps(p, 30); awardSteps(p, 30); expect(p.coins).toBe(1); });
});

describe('streak', () => {
  it('increments on consecutive days, ignores same day, resets after a gap', () => {
    const p = defaultProgress();
    touchStreak(p, '2026-12-01'); expect(p.streak.days).toBe(1);
    touchStreak(p, '2026-12-01'); expect(p.streak.days).toBe(1);
    touchStreak(p, '2026-12-02'); expect(p.streak.days).toBe(2);
    touchStreak(p, '2026-12-05'); expect(p.streak.days).toBe(1);
  });
});

describe('ExamSession', () => {
  it('counts only reps at or above min form', () => {
    const e = new ExamSession(getStyle('muay-thai'), 'white');
    [0.9, 0.8, 0.7, 0.95, 0.6].forEach((s) => e.record('jab', s));
    expect(e.repsDone('jab')).toBe(4);
  });
  it('ignores moves not in the exam', () => {
    const e = new ExamSession(getStyle('muay-thai'), 'white'); e.record('hook', 1); expect(e.repsDone('hook')).toBe(0);
  });
  it('passes after all drills and a won sparring', () => {
    const e = new ExamSession(getStyle('muay-thai'), 'white');
    for (const m of ['jab', 'cross', 'roundhouse', 'teep'] as const) for (let i = 0; i < 5; i++) e.record(m, 0.9);
    expect(e.drillsPassed()).toBe(true);
    expect(e.completeWithSparring(true)).toEqual({ passed: true, newRank: 'yellow' });
  });
  it('boxing promotes novice → amateur', () => {
    const e = new ExamSession(getStyle('boxing'), 'novice');
    for (const m of ['jab', 'cross', 'hook', 'uppercut', 'slip'] as const) for (let i = 0; i < 5; i++) e.record(m, 0.8);
    expect(e.completeWithSparring(true).newRank).toBe('amateur');
  });
  it('fails if sparring is lost or drills incomplete', () => {
    const e = new ExamSession(getStyle('boxing'), 'novice');
    expect(e.completeWithSparring(true).passed).toBe(false);
    for (const m of ['jab', 'cross', 'hook', 'uppercut', 'slip'] as const) for (let i = 0; i < 5; i++) e.record(m, 0.8);
    expect(e.completeWithSparring(false).passed).toBe(false);
  });
  it('throws for a rank with no exam', () => {
    expect(() => new ExamSession(getStyle('boxing'), 'champion')).toThrow();
  });
});
