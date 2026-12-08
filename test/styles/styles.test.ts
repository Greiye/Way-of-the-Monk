import { STYLES, getStyle } from '../../src/styles';
import { EXAM_MIN_FORM, EXAM_REPS } from '../../src/config/thresholds';

describe.each(Object.values(STYLES))('$name pack', (pack) => {
  it('exam moves are moves of the style', () => {
    for (const e of Object.values(pack.exam)) for (const m of e.moves) expect(pack.moves).toContain(m);
  });
  it('rank ids are unique', () => expect(new Set(pack.ranks.map((r) => r.id)).size).toBe(pack.ranks.length));
  it('exam keys exist and are not the last rank', () => {
    const ids = pack.ranks.map((r) => r.id);
    for (const k of Object.keys(pack.exam)) { expect(ids).toContain(k); expect(k).not.toBe(ids[ids.length - 1]); }
  });
  it('exam uses global reps/minForm', () => {
    for (const e of Object.values(pack.exam)) { expect(e.reps).toBe(EXAM_REPS); expect(e.minForm).toBe(EXAM_MIN_FORM); }
  });
});

describe('packs', () => {
  it('muay thai first exam: white → yellow on jab, cross, roundhouse, teep', () => {
    const mt = getStyle('muay-thai');
    expect(mt.ranks[0].id).toBe('white'); expect(mt.ranks[1].id).toBe('yellow');
    expect(mt.exam.white.moves).toEqual(['jab', 'cross', 'roundhouse', 'teep']);
  });
  it('boxing first exam: novice → amateur on all five', () => {
    const b = getStyle('boxing');
    expect(b.ranks.slice(0, 2).map((r) => r.id)).toEqual(['novice', 'amateur']);
    expect(b.exam.novice.moves).toEqual(['jab', 'cross', 'hook', 'uppercut', 'slip']);
  });
});
