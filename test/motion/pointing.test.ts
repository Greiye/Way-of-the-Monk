import { PointDetector } from '../../src/motion/pointing';
import { synth } from '../fixtures/synth';
import { normalizeFrame } from '../../src/pose/geometry';

const events = (seq: 'point-left' | 'point-right', holdMs?: number) => {
  const d = new PointDetector();
  return synth(seq, { holdMs }).map((f) => d.update(normalizeFrame(f, 200))).filter((x) => x !== null);
};

describe('PointDetector', () => {
  it('emits left once for a held left point', () => expect(events('point-left')).toEqual(['left']));
  it('emits right once for a held right point', () => expect(events('point-right')).toEqual(['right']));
  it('ignores a brief raise', () => expect(events('point-left', 200)).toEqual([]));
  it('ignores a jab', () => {
    const d = new PointDetector();
    expect(synth('jab').map((f) => d.update(normalizeFrame(f, 200))).filter(Boolean)).toEqual([]);
  });
});

describe('PointDetector at 45°', () => {
  it('detects a left point from a 45° camera', () => {
    const d = new PointDetector();
    expect(synth('point-left', { view: '45' }).map((f) => d.update(normalizeFrame(f, 200))).filter(Boolean)).toEqual(['left']);
  });
});
