import { calibrate } from '../src/camera/calibrate';
import type { CameraConfig } from '../src/camera/config';
import { TrainingPipeline } from '../src/game/pipeline';
import { makeFrameFilters, smoothFrame } from '../src/pose/filter';
import { L, type PoseFrame } from '../src/pose/types';
import { synth, type SynthOpts, type SynthSeq } from '../src/sim/synth';
import { STYLES } from '../src/styles';

const LEGS = [L.lKnee, L.rKnee, L.lAnkle, L.rAnkle, L.lHeel, L.rHeel, L.lFoot, L.rFoot];
const smooth = (frames: PoseFrame[]) => { const fl = makeFrameFilters(); return frames.map((f) => smoothFrame(fl, f)); };
const std = (a: number[]) => { const m = a.reduce((x, y) => x + y, 0) / a.length; return Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / a.length); };

describe('landmark smoothing', () => {
  it('removes most webcam jitter while standing still', () => {
    const raw = synth('stance', { noise: 0.015, seconds: 4 });
    const sm = smooth(raw);
    const rawStd = std(raw.slice(30).map((f) => f.lm[L.lWrist].x));
    const smStd = std(sm.slice(30).map((f) => f.lm[L.lWrist].x));
    expect(smStd).toBeLessThan(rawStd * 0.4);
  });
  it('still follows a fast punch (peak reach within 10%)', () => {
    const raw = synth('jab', { noise: 0.015 });
    const sm = smooth(raw);
    const reach = (fs: PoseFrame[]) => Math.max(...fs.map((f) => Math.abs(f.lm[L.lWrist].x - f.lm[L.lShoulder].x) + Math.abs(f.lm[L.lWrist].z - f.lm[L.lShoulder].z)));
    expect(reach(sm)).toBeGreaterThan(reach(synth('jab')) * 0.9);
  });
});

describe('visibility flicker', () => {
  const raw = synth('stance', { flicker: LEGS, seconds: 6 });
  const toggles = (fs: PoseFrame[]) => fs.slice(1).filter((f, i) => (f.vis[L.lAnkle] >= 0.5) !== (fs[i].vis[L.lAnkle] >= 0.5)).length;
  it('raw tracking flickers a lot (the problem)', () => { expect(toggles(raw)).toBeGreaterThan(15); });
  it('smoothed visibility switches rarely', () => { expect(toggles(smooth(raw))).toBeLessThanOrEqual(4); });
  it('hidden landmarks hold still instead of jumping', () => {
    const sm = smooth(raw);
    const jumps = sm.slice(1).filter((f, i) => Math.abs(f.lm[L.lAnkle].x - sm[i].lm[L.lAnkle].x) > 30).length;
    expect(jumps).toBe(0);
  });
});

describe('pipeline under realistic noise', () => {
  const cfg: CameraConfig = { mode: 'one', placement: 'front', deviceId: 'x' };
  const opts: SynthOpts = { noise: 0.012, flicker: LEGS };
  const run = (body: 'full' | 'upper', seqs: SynthSeq[], style = STYLES['muay-thai']) => {
    const fl = makeFrameFilters();
    const prep = (fs: PoseFrame[]) => fs.map((f) => smoothFrame(fl, f));
    const c = calibrate(prep(synth('stance', { seconds: 3 })), 'front');
    const p = new TrainingPipeline({ cfg: { ...cfg, body }, cals: { front: c }, style, coaching: 'live' });
    let t0 = 3100;
    return seqs.flatMap((seq) => { const fs = prep(synth(seq, { ...opts, t0 })); t0 = fs[fs.length - 1].t + 34; return fs.flatMap((f) => p.push(f)); });
  };
  it('flickering legs while standing produce no strikes or cues', () => {
    expect(run('full', ['stance', 'stance', 'stance', 'stance'])).toEqual([]);
  });
  it('jabs are still found and counted with flickering legs', () => {
    const ev = run('full', ['jab', 'stance', 'jab', 'stance', 'jab']);
    expect(ev.filter((e) => e.counted && e.attempt.move === 'jab').length).toBe(3);
    expect(ev.some((e) => e.evaluation.cue?.includes('legs'))).toBe(false);
  });
  it('slips and hooks are still read correctly with flickering legs', () => {
    const ev = run('full', ['slip', 'stance', 'hook', 'stance', 'slip', 'stance', 'hook'], STYLES.boxing);
    expect(ev.filter((e) => e.counted).map((e) => e.attempt.move)).toEqual(['slip', 'hook', 'slip', 'hook']);
    expect(ev.some((e) => e.evaluation.cue?.includes('legs'))).toBe(false);
  });
  it('upper-body framing: no leg data at all, punches and slips still read', () => {
    const fl = makeFrameFilters();
    const prep = (fs: PoseFrame[]) => fs.map((f) => smoothFrame(fl, f));
    const c = calibrate(prep(synth('stance', { seconds: 3, upperOnly: true })), 'front', 'upper');
    const p = new TrainingPipeline({ cfg: { ...cfg, body: 'upper' }, cals: { front: c }, style: STYLES.boxing, coaching: 'live' });
    let t0 = 3100;
    const ev = (['jab', 'stance', 'slip', 'stance', 'cross'] as SynthSeq[]).flatMap((seq) => { const fs = prep(synth(seq, { noise: 0.012, upperOnly: true, t0 })); t0 = fs[fs.length - 1].t + 34; return fs.flatMap((f) => p.push(f)); });
    expect(ev.filter((e) => e.counted).map((e) => e.attempt.move)).toEqual(['jab', 'slip', 'cross']);
  });
  it('good jabs never trigger a coach call', () => {
    const seqs: SynthSeq[] = Array.from({ length: 12 }, (_, i) => (i % 2 ? 'stance' : 'jab'));
    expect(run('full', seqs).filter((e) => e.call && e.call.kind !== 'praise')).toEqual([]);
  });
});
