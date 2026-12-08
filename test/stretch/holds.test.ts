import { HoldScorer, RITUAL, HOLDS, targetDepth } from '../../src/stretch/holds';
import { cal } from '../strikes/helpers';
import { synth, type SynthSeq } from '../fixtures/synth';

const c = cal('front');
function run(spec: (typeof RITUAL)[number], seq: SynthSeq, opts = {}) {
  const s = new HoldScorer(spec, c);
  let last = s.update(synth(seq, opts)[0]);
  const all = [];
  for (const f of synth(seq, opts)) { last = s.update(f); all.push(last); }
  return { last, all };
}

describe('ritual', () => {
  it('is squat 30, hamstring 30, quad 20 per side, cossack 20 per side', () => {
    expect(RITUAL.map((h) => [h.id, h.side ?? null, h.durationS])).toEqual([
      ['squat', null, 30], ['hamstring', null, 30], ['quad', 'left', 20], ['quad', 'right', 20], ['cossack', 'left', 20], ['cossack', 'right', 20],
    ]);
  });
});

describe('HoldScorer', () => {
  const cases: [keyof typeof HOLDS, SynthSeq][] = [['squat', 'squat-hold'], ['hamstring', 'hamstring-hold'], ['quad-right', 'quad-hold'], ['cossack-left', 'cossack-hold']];
  it.each(cases)('%s completes with full depth', (id, seq) => {
    const { last, all } = run(HOLDS[id], seq);
    expect(all.some((r) => r.done)).toBe(true);
    expect(Math.max(...all.map((r) => r.depth))).toBeGreaterThanOrEqual(0.95);
    void last;
  });
  it.each(Object.keys(HOLDS) as (keyof typeof HOLDS)[])('%s is never in pose during a fight stance', (id) => {
    expect(run(HOLDS[id], 'stance').all.some((r) => r.inPose)).toBe(false);
  });
  it('wrong side does not count (quad-left on a right-leg quad)', () => {
    expect(run(HOLDS['quad-left'], 'quad-hold').all.some((r) => r.inPose)).toBe(false);
  });
  it('still hold scores stillness >= 0.9; noisy < 0.5', () => {
    expect(run(HOLDS.squat, 'squat-hold').all[600].stillness).toBeGreaterThanOrEqual(0.9);
    expect(run(HOLDS.squat, 'squat-hold', { noise: 0.05 }).all[600].stillness).toBeLessThan(0.5);
  });
  it('timer only advances while in pose', () => {
    const { last } = run(HOLDS.squat, 'squat-hold', { seconds: 10 });
    expect(last.heldS).toBeGreaterThan(9); expect(last.heldS).toBeLessThan(11.5);
    expect(last.done).toBe(false);
  });
});

describe('targetDepth', () => {
  it('never asks more than 10% past personal best', () => {
    expect(targetDepth(0.5)).toBeCloseTo(0.55);
    expect(targetDepth(0.95)).toBe(1);
    expect(targetDepth(0)).toBeCloseTo(0.5);
  });
});
