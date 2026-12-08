import { bestView, type CameraConfig } from '../../src/camera/config';

const front: CameraConfig = { mode: 'one', placement: 'front', deviceId: 'a' };
const fortyFive: CameraConfig = { mode: 'one', placement: '45', deviceId: 'a' };
const two: CameraConfig = { mode: 'two', front: 'a', side: 'b' };

describe('bestView', () => {
  it('front-only cannot judge punch extension', () => expect(bestView('punch-extension', front)).toBeNull());
  it('front judges guard well', () => expect(bestView('guard', front)).toEqual({ view: 'front', suit: 'good' }));
  it('45 judges teep hip weakly', () => expect(bestView('teep-hip', fortyFive)).toEqual({ view: '45', suit: 'weak' }));
  it('two-cam uses side for teep hip', () => expect(bestView('teep-hip', two)).toEqual({ view: 'side', suit: 'good' }));
  it('two-cam uses front for pivot', () => expect(bestView('pivot', two)).toEqual({ view: 'front', suit: 'good' }));
  it('front-only cannot judge lean back', () => expect(bestView('lean-back', front)).toBeNull());
});
