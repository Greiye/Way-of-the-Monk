import { buildDebrief } from '../../src/game/debrief';
import type { Attempt } from '../../src/game/coach';
import type { CheckId, CheckResult, MoveId } from '../../src/form/types';

const r = (id: CheckId, status: CheckResult['status']): CheckResult => ({ id, status, confidence: 0.9 });
const mk = (move: MoveId, i: number, results: CheckResult[], score: number): Attempt => ({ t: i * 1000, move, results, score, window: { t0: i * 1000 - 400, t1: i * 1000 } });

const roundhouses = Array.from({ length: 20 }, (_, i) => mk('roundhouse', i, [r('hip-turnover', i < 14 ? 'fail' : 'pass'), r('kick-height', i === 0 ? 'fail' : 'pass'), r('guard', 'pass')], i < 14 ? 0.5 + i * 0.01 : 0.9 + (i - 14) * 0.01));
const jabs = Array.from({ length: 2 }, (_, i) => mk('jab', 100 + i, [r('chin', 'fail')], 0.3));

describe('buildDebrief', () => {
  const d = buildDebrief([...roundhouses, ...jabs], undefined, '2026-12-08');
  it('ranks the most frequent fault first with counts', () => {
    expect(d.fixes[0]).toMatchObject({ check: 'hip-turnover', move: 'roundhouse', fails: 14, of: 20 });
    expect(d.fixes[0].text).toContain('14 of 20');
    expect(d.fixes[0].drill.length).toBeGreaterThan(10);
  });
  it('worst/best are lowest/highest scoring attempts of the move', () => {
    expect(d.fixes[0].worst.score).toBe(0.5); expect(d.fixes[0].best.score).toBeCloseTo(0.95);
  });
  it('keeps at most 3 fixes and excludes checks with < 3 attempts', () => {
    expect(d.fixes.length).toBeLessThanOrEqual(3);
    expect(d.fixes.find((f) => f.move === 'jab')).toBeUndefined();
  });
  it('lists strengths at >= 90% pass with >= 5 attempts', () => {
    expect(d.strengths).toContainEqual({ check: 'guard', move: 'roundhouse', rate: 1 });
    expect(d.strengths.find((s) => s.check === 'kick-height')).toMatchObject({ rate: 0.95 });
  });
  it('per-move table and summary', () => {
    expect(d.perMove.roundhouse!.count).toBe(20);
    expect(d.summary).toEqual({ date: '2026-12-08', perMove: { roundhouse: d.perMove.roundhouse!.avg, jab: 0.3 } });
  });
  it('trend vs previous session', () => {
    const d2 = buildDebrief(jabs, { date: '2026-12-07', perMove: { jab: 0.2 } }, '2026-12-08');
    expect(d2.trend!.jab).toBeCloseTo(0.1);
  });
  it('empty session is safe', () => {
    expect(buildDebrief([], undefined, '2026-12-08')).toMatchObject({ fixes: [], strengths: [] });
  });
});
