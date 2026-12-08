import { calibrate, CalibrationError } from '../../src/camera/calibrate';
import { synth } from '../fixtures/synth';

describe('calibrate', () => {
  it('detects orthodox and torso length (front)', () => {
    const c = calibrate(synth('stance'), 'front');
    expect(c.stance).toBe('orthodox');
    expect(c.torso).toBeCloseTo(200, -1);
  });
  it.each(['front', 'side', '45'] as const)('detects southpaw (%s)', (view) => {
    expect(calibrate(synth('stance', { stance: 'southpaw', view }), view).stance).toBe('southpaw');
  });
  it.each(['side', '45'] as const)('detects orthodox (%s)', (view) => {
    expect(calibrate(synth('stance', { view }), view).stance).toBe('orthodox');
  });
  it('rejects movement', () => {
    expect(() => calibrate(synth('jab'), 'front')).toThrowError(expect.objectContaining({ reason: 'moving' }));
  });
  it('rejects legs out of frame as too-close', () => {
    expect(() => calibrate(synth('stance', { dropLimb: 'leftLeg' }), 'front')).toThrowError(expect.objectContaining({ reason: 'too-close' }));
  });
  it('rejects nobody visible', () => {
    expect(() => calibrate(synth('empty', { seconds: 3 }), 'front')).toThrowError(expect.objectContaining({ reason: 'not-visible' }));
  });
  it('rejects under 2 seconds', () => {
    expect(() => calibrate(synth('stance', { seconds: 1 }), 'front')).toThrowError(expect.objectContaining({ reason: 'too-short' }));
  });
  it('throws CalibrationError instances', () => {
    try { calibrate(synth('jab'), 'front'); } catch (e) { expect(e).toBeInstanceOf(CalibrationError); }
  });
});
