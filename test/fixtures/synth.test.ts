import { synth, SIM_FRAME, type SynthSeq } from './synth';
import { angle, dist2d, normalizeFrame, torsoLength } from '../../src/pose/geometry';
import { L } from '../../src/pose/types';

const ALL: SynthSeq[] = ['stance', 'walk', 'jog', 'jab', 'cross', 'hook', 'uppercut', 'roundhouse', 'teep', 'slip',
  'point-left', 'point-right', 'squat-hold', 'hamstring-hold', 'quad-hold', 'cossack-hold', 'guard-drop-jab',
  'lean-back-roundhouse', 'no-pivot-roundhouse', 'lift-teep', 'empty'];

describe('synth', () => {
  it.each(ALL)('%s returns >= 15 frames at 30 fps with 33 landmarks', (s) => {
    const f = synth(s);
    expect(f.length).toBeGreaterThanOrEqual(15);
    expect(f[0].lm).toHaveLength(33);
    expect(f[1].t - f[0].t).toBeCloseTo(1000 / 30);
  });

  it('torso is ~200 px', () => {
    expect(torsoLength(synth('stance')[0])).toBeCloseTo(200, -1);
  });

  it('jab lead elbow peaks >= 165 degrees (side view)', () => {
    const peak = Math.max(...synth('jab', { view: 'side' }).map((f) => angle(f.lm[L.lShoulder], f.lm[L.lElbow], f.lm[L.lWrist])));
    expect(peak).toBeGreaterThanOrEqual(165);
  });

  it('guard-drop-jab rear wrist leaves the face', () => {
    const max = Math.max(...synth('guard-drop-jab').map((f) => { const n = normalizeFrame(f, 200); return dist2d(n.lm[L.rWrist], n.lm[L.nose]); }));
    expect(max).toBeGreaterThan(0.6);
  });

  it('walk alternates knee lifts', () => {
    const fr = synth('walk', { seconds: 3 });
    const lifts = fr.map((f) => (f.lm[L.lKnee].y < f.lm[L.rKnee].y - 20 ? 'L' : f.lm[L.rKnee].y < f.lm[L.lKnee].y - 20 ? 'R' : '-'));
    const seq = lifts.filter((x, i) => x !== '-' && x !== lifts[i - 1]).join('');
    expect(seq).toMatch(/^(LR)+L?$|^(RL)+R?$/);
  });

  it('southpaw mirrors the lead foot', () => {
    const o = synth('stance')[0], s = synth('stance', { stance: 'southpaw' })[0];
    expect(o.lm[L.lAnkle].x).toBeCloseTo(SIM_FRAME.w - s.lm[L.rAnkle].x);
  });

  it('dropLimb lowers visibility on that leg', () => {
    const f = synth('roundhouse', { dropLimb: 'rightLeg' })[0];
    expect(f.vis[L.rAnkle]).toBeLessThan(0.5);
    expect(f.vis[L.lAnkle]).toBe(1);
  });

  it('empty has no visible landmarks', () => {
    expect(Math.max(...synth('empty')[0].vis)).toBe(0);
  });
});
