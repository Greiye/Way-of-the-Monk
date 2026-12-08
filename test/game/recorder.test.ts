import { SkeletonRecorder } from '../../src/game/recorder';
import { synth } from '../fixtures/synth';

describe('SkeletonRecorder', () => {
  it('slices frames in range', () => {
    const r = new SkeletonRecorder(); synth('stance').forEach((f) => r.push(f));
    const s = r.slice(500, 1000);
    expect(s.length).toBeGreaterThan(10);
    expect(s.every((f) => f.t >= 500 && f.t <= 1000)).toBe(true);
  });
  it('filters by view', () => {
    const r = new SkeletonRecorder(); synth('stance').forEach((f) => r.push(f)); synth('stance', { view: 'side' }).forEach((f) => r.push(f));
    expect(r.slice(0, 3000, 'side').every((f) => f.view === 'side')).toBe(true);
  });
  it('drops frames older than maxSeconds', () => {
    const r = new SkeletonRecorder(2); synth('stance', { seconds: 5 }).forEach((f) => r.push(f));
    expect(r.slice(0, 2000)).toHaveLength(0);
    expect(r.size()).toBeLessThanOrEqual(61);
  });
});
