import { LiveCoach, type Attempt } from '../../src/game/coach';
import type { CheckId, CheckResult, MoveId } from '../../src/form/types';

const r = (id: CheckId, status: CheckResult['status'], value?: number, confidence = 0.9): CheckResult => ({ id, status, confidence, value });
let t = 0;
const att = (move: MoveId, results: CheckResult[], at?: number): Attempt => {
  t = at ?? t + 2000;
  return { t, move, results, score: 0, window: { t0: t - 500, t1: t } };
};
const g = (s: CheckResult['status'], v?: number) => [r('guard', s, v)];
const S = (xs: string) => xs.split(' ') as CheckResult['status'][];

beforeEach(() => { t = 0; });

describe('LiveCoach', () => {
  it('calls a fault on the 4th fail within the last 6, and only then', () => {
    const c = new LiveCoach();
    const out = S('fail pass fail fail pass fail pass').map((s) => c.onAttempt(att('jab', g(s))));
    expect(out.map((x) => x?.kind ?? null)).toEqual([null, null, null, null, null, 'call', null]);
    expect(out[5]).toMatchObject({ move: 'jab', check: 'guard' });
    expect(out[5]!.text).toBe('Your guard drops on the jab — 4 of your last 6. Bring the rear hand back to your cheek.');
  });

  it('says what it measured', () => {
    const c = new LiveCoach();
    const out = [0.9, 1.0, 1.1, 1.2].map((v) => c.onAttempt(att('jab', g('fail', v))));
    expect(out[3]!.text).toBe('Your guard drops on the jab — 4 of your last 4. Your other hand drifts about 55 cm from your face. Bring the rear hand back to your cheek.');
    const h = new LiveCoach();
    const hk = [130, 128, 135, 131].map((v) => h.onAttempt(att('hook', [r('hook-elbow', 'fail', v)])));
    expect(hk[3]!.text).toContain('Your elbow is at about 131° — aim for 90.');
  });

  it('stays quiet when results are a coin flip (noisy tracking)', () => {
    const c = new LiveCoach();
    const out = Array.from({ length: 20 }, (_, i) => c.onAttempt(att('jab', g(i % 2 ? 'fail' : 'pass'))));
    expect(out.filter(Boolean)).toEqual([]);
  });

  it('ignores low-confidence results', () => {
    const c = new LiveCoach();
    const out = Array.from({ length: 8 }, () => c.onAttempt(att('jab', [r('guard', 'fail', undefined, 0.54)])));
    expect(out.filter(Boolean)).toEqual([]);
  });

  it('praises after 3 straight passes following a call, naming what improved', () => {
    const c = new LiveCoach();
    S('fail fail fail fail').forEach((s) => c.onAttempt(att('jab', g(s))));
    const out = S('pass pass pass').map((s) => c.onAttempt(att('jab', g(s))));
    expect(out.map((x) => x?.kind ?? null)).toEqual([null, null, 'praise']);
    expect(out[2]!.text).toBe("That's it — hand stays home. Keep it.");
  });

  it('follows up after 6 more attempts without improvement, then cools down for 60 s', () => {
    const c = new LiveCoach();
    for (let i = 0; i < 4; i++) c.onAttempt(att('jab', g('fail')));
    const out = Array.from({ length: 6 }, () => c.onAttempt(att('jab', g('fail'))));
    expect(out.map((x) => x?.kind ?? null)).toEqual([null, null, null, null, null, 'followup']);
    expect(out[5]!.text).toBe('Still dropping the guard. Try this: Touch your cheek with the glove after every strike.');
    const tF = t;
    const later = [];
    while (t < tF + 58000) later.push(c.onAttempt(att('jab', g('fail'))));
    expect(later.filter(Boolean)).toEqual([]);
    expect(c.onAttempt(att('jab', g('fail'), tF + 61000))?.kind).toBe('call');
  });

  it('calls protective faults first and spaces calls by 10 s', () => {
    const c = new LiveCoach();
    const both = () => [r('punch-extension', 'fail'), r('guard', 'fail')];
    [0, 1000, 2000].forEach((at) => c.onAttempt(att('jab', both(), at)));
    expect(c.onAttempt(att('jab', both(), 3000))).toMatchObject({ check: 'guard' });
    expect(c.onAttempt(att('jab', both(), 9000))).toBeNull();
    expect(c.onAttempt(att('jab', both(), 13500))).toMatchObject({ check: 'punch-extension' });
  });

  it('never triggers on uncertain or unavailable results', () => {
    const c = new LiveCoach();
    const out = Array.from({ length: 8 }, (_, i) => c.onAttempt(att('jab', g(i % 2 ? 'uncertain' : 'unavailable'))));
    expect(out.filter(Boolean)).toEqual([]);
  });

  it('tracks moves separately', () => {
    const c = new LiveCoach();
    for (let i = 0; i < 3; i++) { c.onAttempt(att('jab', g('fail'))); c.onAttempt(att('cross', g('fail'))); }
    expect(c.onAttempt(att('cross', g('fail')))).toMatchObject({ move: 'cross' });
  });

  it('warn is not a fail', () => {
    const c = new LiveCoach();
    expect(Array.from({ length: 8 }, () => c.onAttempt(att('jab', g('warn')))).filter(Boolean)).toEqual([]);
  });

  it('says it cannot see you after repeated unjudgeable attempts, once per minute', () => {
    const c = new LiveCoach();
    expect(c.onUnclear(0, 'jab')).toBeNull();
    expect(c.onUnclear(2000, 'jab')).toBeNull();
    expect(c.onUnclear(4000, 'jab')).toMatchObject({ kind: 'tracking' });
    expect([6000, 8000, 10000, 30000].map((x) => c.onUnclear(x, 'jab')).filter(Boolean)).toEqual([]);
    expect([70000, 72000, 74000].map((x) => c.onUnclear(x, 'jab')).filter(Boolean)).toHaveLength(1);
  });
});
