import { framingStatus } from '../src/camera/framing';
import { synth } from '../src/sim/synth';
import { L, type PoseFrame } from '../src/pose/types';

const W = 720, H = 600;
const base = (): PoseFrame => synth('stance', { view: 'front' })[0];
const shift = (f: PoseFrame, dx: number, dy = 0): PoseFrame => ({ ...f, lm: f.lm.map((p) => ({ ...p, x: p.x + dx, y: p.y + dy })) });

describe('framingStatus', () => {
  it('is ok when the whole body is inside the frame', () => {
    const s = framingStatus(base(), W, H);
    expect(s.ok).toBe(true);
    expect(s.message).toBe('');
  });
  it('reports nobody when there is no frame', () => {
    expect(framingStatus(null, W, H)).toMatchObject({ ok: false, issue: 'nobody' });
  });
  it('asks to step back when feet are below the frame', () => {
    expect(framingStatus(shift(base(), 0, 200), W, H)).toMatchObject({ ok: false, issue: 'feet' });
  });
  it('asks to step back when feet are not visible', () => {
    const f = base(); f.vis[L.lAnkle] = 0.1; f.vis[L.rAnkle] = 0.1;
    expect(framingStatus(f, W, H)).toMatchObject({ ok: false, issue: 'feet' });
  });
  it('flags the head when it is cut off at the top', () => {
    expect(framingStatus(shift(base(), 0, -260), W, H).issue).toBe('head');
  });
  it('gives player-relative direction: image left edge means move to your left', () => {
    // player's left = image +x, so a body off the image's left (low x) must move toward +x = their left
    const s = framingStatus(shift(base(), -300), W, H);
    expect(s.issue).toBe('side');
    expect(s.message).toMatch(/your left/);
    expect(framingStatus(shift(base(), 300), W, H).message).toMatch(/your right/);
  });
});
