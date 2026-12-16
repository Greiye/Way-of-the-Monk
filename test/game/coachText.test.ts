import { COACH_DETAIL, COACH_TEXT, DRILLS, PRIORITY, WEIGHT } from '../../src/game/coachText';
import { CHECKS } from '../../src/form/checks';

const IDS = CHECKS.map((c) => c.id);

describe('coach text', () => {
  it('every form check has a priority, coaching text and a drill', () => {
    for (const id of IDS) {
      expect(PRIORITY[id]).toBeDefined();
      expect(COACH_TEXT[id]).toBeDefined();
      expect(DRILLS[id]).toBeDefined();
    }
  });

  it('has no entries for checks that do not exist', () => {
    for (const table of [PRIORITY, COACH_TEXT, DRILLS, COACH_DETAIL]) for (const k of Object.keys(table)) expect(IDS).toContain(k);
  });

  it('every text field is filled in', () => {
    for (const id of IDS) {
      const t = COACH_TEXT[id];
      for (const k of ['fault', 'fault_short', 'fix', 'alt_fix', 'praise'] as const) expect(t[k].trim().length).toBeGreaterThan(0);
      expect(t.fix).not.toBe(t.alt_fix);
      expect(DRILLS[id].trim().length).toBeGreaterThan(0);
    }
  });

  it('safety checks (guard, chin) carry the most weight', () => {
    expect(PRIORITY.guard).toBe(1);
    expect(PRIORITY.chin).toBe(1);
    expect(WEIGHT[1]).toBeGreaterThan(WEIGHT[2]);
    expect(WEIGHT[2]).toBeGreaterThan(WEIGHT[3]);
  });
});

describe('coach detail', () => {
  it('converts torso units to centimetres (torso ≈ 50 cm)', () => {
    expect(COACH_DETAIL.guard!(0.8)).toBe('Your other hand drifts about 40 cm from your face.');
    expect(COACH_DETAIL['slip-depth']!(0.2)).toBe('Your head moves about 10 cm — aim for 18 cm or more.');
  });

  it('shows recovery time in seconds with one decimal', () => {
    expect(COACH_DETAIL.recovery!(1240)).toBe('It takes 1.2 s to come back — aim for under 0.8.');
  });

  it('rounds angles to whole degrees', () => {
    expect(COACH_DETAIL['hook-elbow']!(123.6)).toBe('Your elbow is at about 124° — aim for 90.');
    expect(COACH_DETAIL['lean-back']!(41.2)).toBe("You're leaning back about 41°.");
  });

  it('every detail line reads as a sentence with a number in it', () => {
    for (const [id, f] of Object.entries(COACH_DETAIL)) {
      const s = f!(1.234);
      expect(s).toMatch(/\d/);
      expect(s.endsWith('.')).toBe(true);
      expect(IDS).toContain(id);
    }
  });
});
