import { LiveCoach, type Attempt } from '../../src/game/coach';
import type { CheckId, CheckResult, MoveId } from '../../src/form/types';

const r = (id: CheckId, status: CheckResult['status']): CheckResult => ({ id, status, confidence: 0.9 });
let t = 0;
const att = (move: MoveId, results: CheckResult[], at?: number): Attempt => {
  t = at ?? t + 2000;
  return { t, move, results, score: 0, window: { t0: t - 500, t1: t } };
};
const g = (s: CheckResult['status']) => [r('guard', s)];

beforeEach(() => { t = 0; });

describe('LiveCoach', () => {
  it('calls a fault on the 3rd fail within the last 5, and only then', () => {
    const c = new LiveCoach();
    const out = ['fail', 'pass', 'fail', 'fail', 'pass'].map((s) => c.onAttempt(att('jab', g(s as CheckResult['status']))));
    expect(out.map((x) => x?.kind ?? null)).toEqual([null, null, null, 'call', null]);
    expect(out[3]).toMatchObject({ move: 'jab', check: 'guard', text: 'Your guard drops on the jab. Bring the rear hand back to your cheek.' });
  });

  it('praises after 3 straight passes following a call', () => {
    const c = new LiveCoach();
    ['fail', 'fail', 'fail'].forEach((s) => c.onAttempt(att('jab', g(s as 'fail'))));
    const out = ['pass', 'pass', 'pass'].map(() => c.onAttempt(att('jab', g('pass'))));
    expect(out.map((x) => x?.kind ?? null)).toEqual([null, null, 'praise']);
    expect(out[2]!.text).toBe("That's it. Keep it.");
  });

  it('follows up after 5 more attempts without improvement, then cools down for 60 s', () => {
    const c = new LiveCoach();
    for (let i = 0; i < 3; i++) c.onAttempt(att('jab', g('fail')));
    const out = Array.from({ length: 5 }, () => c.onAttempt(att('jab', g('fail'))));
    expect(out.map((x) => x?.kind ?? null)).toEqual([null, null, null, null, 'followup']);
    expect(out[4]!.text).toBe('Still dropping the guard. Try this: Touch your cheek with the glove after every strike.');
    const tF = t;
    const later = [];
    while (t < tF + 58000) later.push(c.onAttempt(att('jab', g('fail'))));
    expect(later.filter(Boolean)).toEqual([]);
    expect(c.onAttempt(att('jab', g('fail'), tF + 61000))?.kind).toBe('call');
  });

  it('calls protective faults first and spaces calls by 8 s', () => {
    const c = new LiveCoach();
    const both = (s: 'fail') => [r('punch-extension', s), r('guard', s)];
    c.onAttempt(att('jab', both('fail'), 0)); c.onAttempt(att('jab', both('fail'), 1000));
    const first = c.onAttempt(att('jab', both('fail'), 2000));
    expect(first).toMatchObject({ check: 'guard' });
    expect(c.onAttempt(att('jab', both('fail'), 5000))).toBeNull();
    expect(c.onAttempt(att('jab', both('fail'), 10500))).toMatchObject({ check: 'punch-extension' });
  });

  it('never triggers on uncertain or unavailable results', () => {
    const c = new LiveCoach();
    const out = Array.from({ length: 6 }, (_, i) => c.onAttempt(att('jab', g(i % 2 ? 'uncertain' : 'unavailable'))));
    expect(out.filter(Boolean)).toEqual([]);
  });

  it('tracks moves separately', () => {
    const c = new LiveCoach();
    c.onAttempt(att('jab', g('fail'))); c.onAttempt(att('cross', g('fail'))); c.onAttempt(att('jab', g('fail')));
    expect(c.onAttempt(att('cross', g('fail')))).toBeNull();
    expect(c.onAttempt(att('jab', g('fail')))).toMatchObject({ move: 'jab' });
  });

  it('warn is not a fail', () => {
    const c = new LiveCoach();
    expect(Array.from({ length: 5 }, () => c.onAttempt(att('jab', g('warn')))).filter(Boolean)).toEqual([]);
  });
});
