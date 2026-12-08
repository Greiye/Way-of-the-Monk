import { presenceState } from '../../src/runtime/presence';
import { synth } from '../fixtures/synth';

describe('presenceState', () => {
  const f = synth('stance')[0];
  it('nobody when no pose', () => expect(presenceState(0, null)).toBe('nobody'));
  it('multiple when two poses', () => expect(presenceState(2, f)).toBe('multiple'));
  it('ok for one visible person', () => expect(presenceState(1, f)).toBe('ok'));
  it('nobody when the one pose is not visible', () => expect(presenceState(1, synth('empty')[0])).toBe('nobody'));
});
