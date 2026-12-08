import { wideZoom } from '../src/runtime/cameras';

describe('wideZoom', () => {
  it('picks 0.5 when the camera can zoom out that far', () => {
    expect(wideZoom({ zoom: { min: 0.5, max: 10 } })).toBe(0.5);
  });
  it('clamps to the widest the camera allows above 0.5', () => {
    expect(wideZoom({ zoom: { min: 0.6, max: 8 } })).toBe(0.6);
  });
  it('does not go wider than 0.5 even if allowed', () => {
    expect(wideZoom({ zoom: { min: 0.3, max: 8 } })).toBe(0.5);
  });
  it('returns null when the camera has no wide zoom', () => {
    expect(wideZoom({ zoom: { min: 1, max: 4 } })).toBeNull();
    expect(wideZoom({})).toBeNull();
    expect(wideZoom(undefined)).toBeNull();
  });
});
