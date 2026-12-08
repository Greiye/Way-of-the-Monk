import { evaluateStrike, scoreResults } from '../../src/form/evaluate';
import type { CameraConfig } from '../../src/camera/config';
import type { CheckResult, MoveId } from '../../src/form/types';
import type { ViewId } from '../../src/pose/types';
import { windows } from '../strikes/helpers';
import type { SynthSeq } from '../fixtures/synth';

const FRONT: CameraConfig = { mode: 'one', placement: 'front', deviceId: 'a' };
const F45: CameraConfig = { mode: 'one', placement: '45', deviceId: 'a' };
const TWO: CameraConfig = { mode: 'two', front: 'a', side: 'b' };
const SETUPS: [string, CameraConfig, ViewId[]][] = [['front', FRONT, ['front']], ['45', F45, ['45']], ['two', TWO, ['front', 'side']]];

function evalSeq(seq: SynthSeq, move: MoveId, cfg: CameraConfig, views: ViewId[], opts = {}) {
  const { wins, cals } = windows(seq, views, opts);
  expect(wins).toHaveLength(1);
  return evaluateStrike(wins[0], move, cfg, cals);
}
const byId = (r: CheckResult[], id: string) => r.find((x) => x.id === id)!;

const CLEAN: [SynthSeq, MoveId][] = [['jab', 'jab'], ['cross', 'cross'], ['hook', 'hook'], ['uppercut', 'uppercut'], ['roundhouse', 'roundhouse'], ['teep', 'teep'], ['slip', 'slip']];

describe('evaluateStrike', () => {
  for (const [name, cfg, views] of SETUPS) {
    for (const stance of ['orthodox', 'southpaw'] as const) {
      it.each(CLEAN)(`clean %s passes every scored check (${name}, ${stance})`, (seq, move) => {
        const r = evalSeq(seq, move, cfg, views, { stance });
        const bad = r.results.filter((x) => x.status === 'fail' || x.status === 'warn');
        expect(bad).toEqual([]);
        expect(r.score).toBe(1);
      });
    }
  }

  it('dropped guard on the jab fails guard with "Hands up"', () => {
    const r = evalSeq('guard-drop-jab', 'jab', FRONT, ['front']);
    expect(byId(r.results, 'guard').status).toBe('fail');
    expect(r.cue).toBe('Hands up');
  });

  it('the jab window follows the punching hand even when the guard hand drops', () => {
    expect(windows('guard-drop-jab').wins[0].limb).toBe('lw');
  });

  it('leaning back on the roundhouse fails with a side camera', () => {
    expect(byId(evalSeq('lean-back-roundhouse', 'roundhouse', TWO, ['front', 'side']).results, 'lean-back').status).toBe('fail');
  });

  it('lean-back is unavailable with a front camera only', () => {
    expect(byId(evalSeq('lean-back-roundhouse', 'roundhouse', FRONT, ['front']).results, 'lean-back').status).toBe('unavailable');
  });

  it('no pivot fails pivot (front)', () => {
    const r = evalSeq('no-pivot-roundhouse', 'roundhouse', FRONT, ['front']);
    expect(byId(r.results, 'pivot').status).toBe('fail');
    expect(r.cue).toBe('Pivot the standing foot');
  });

  it('lifting instead of pushing fails teep-hip (two-cam)', () => {
    expect(byId(evalSeq('lift-teep', 'teep', TWO, ['front', 'side']).results, 'teep-hip').status).toBe('fail');
  });

  it('low visibility makes every check uncertain with a step-back cue', () => {
    const r = evalSeq('roundhouse', 'roundhouse', FRONT, ['front'], { dropLimb: 'rightLeg' });
    expect(r.results.filter((x) => x.status !== 'unavailable').every((x) => x.status === 'uncertain')).toBe(true);
    expect(r.cue).toBe("Step back — I can't see your legs");
  });

  it('weak views lower confidence', () => {
    const r = evalSeq('teep', 'teep', F45, ['45']);
    expect(byId(r.results, 'teep-hip').confidence).toBeLessThan(0.6);
  });
});

describe('scoreResults', () => {
  it('one fail of four scored checks = 0.75, ignoring uncertain/unavailable', () => {
    const r = (status: CheckResult['status']): CheckResult => ({ id: 'guard', status, confidence: 0.9 });
    expect(scoreResults([r('pass'), r('pass'), r('pass'), r('fail'), r('uncertain'), r('unavailable')])).toBe(0.75);
  });
});
