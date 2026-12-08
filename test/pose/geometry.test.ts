import { angle, normalizeFrame, dist } from '../../src/pose/geometry';
import type { PoseFrame, Vec3 } from '../../src/pose/types';
import { L } from '../../src/pose/types';

const v = (x: number, y: number, z = 0): Vec3 => ({ x, y, z });

describe('angle', () => {
  it('is 90 at a right angle', () => {
    expect(angle(v(0, 0), v(0, 1), v(1, 1))).toBeCloseTo(90);
  });
  it('is 180 on a straight line', () => {
    expect(angle(v(0, 0), v(0, 1), v(0, 2))).toBeCloseTo(180);
  });
});

describe('normalizeFrame', () => {
  it('puts hip-mid at origin and shoulder-mid at distance 1', () => {
    const lm: Vec3[] = Array.from({ length: 33 }, () => v(100, 100));
    lm[L.lShoulder] = v(80, 100); lm[L.rShoulder] = v(120, 100);
    lm[L.lHip] = v(90, 300); lm[L.rHip] = v(110, 300);
    const f: PoseFrame = { t: 0, view: 'front', lm, vis: lm.map(() => 1) };
    const n = normalizeFrame(f, 200);
    const hip = { x: (n.lm[L.lHip].x + n.lm[L.rHip].x) / 2, y: (n.lm[L.lHip].y + n.lm[L.rHip].y) / 2, z: 0 };
    const sh = { x: (n.lm[L.lShoulder].x + n.lm[L.rShoulder].x) / 2, y: (n.lm[L.lShoulder].y + n.lm[L.rShoulder].y) / 2, z: 0 };
    expect(hip.x).toBeCloseTo(0); expect(hip.y).toBeCloseTo(0);
    expect(dist(hip, sh)).toBeCloseTo(1);
  });
});
