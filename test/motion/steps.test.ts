import { StepDetector } from '../../src/motion/steps';
import { synth, type SynthSeq } from '../fixtures/synth';
import { normalizeFrame } from '../../src/pose/geometry';

function run(seq: SynthSeq, opts = {}) {
  const d = new StepDetector();
  let last = { steps: 0, cadence: 0, gait: 'idle' as string };
  for (const f of synth(seq, opts)) last = d.update(normalizeFrame(f, 200));
  return last;
}

describe('StepDetector', () => {
  it('counts walking steps', () => {
    const r = run('walk', { seconds: 4 });
    expect(Math.abs(r.steps - 7)).toBeLessThanOrEqual(1);
  });
  it('classifies walking as walk', () => {
    const d = new StepDetector(); const fr = synth('walk', { seconds: 4 });
    let g = ''; for (const f of fr.slice(0, fr.length - 5)) g = d.update(normalizeFrame(f, 200)).gait;
    expect(g).toBe('walk');
  });
  it('classifies jogging as jog', () => {
    const d = new StepDetector(); const fr = synth('jog', { seconds: 4 });
    let g = ''; for (const f of fr.slice(0, fr.length - 5)) g = d.update(normalizeFrame(f, 200)).gait;
    expect(g).toBe('jog');
  });
  it('ignores standing still', () => expect(run('stance').steps).toBe(0));
  it('ignores punches', () => expect(run('jab').steps).toBe(0));
  it('ignores a roundhouse kick', () => expect(run('roundhouse').steps).toBe(0));
  it('ignores a teep', () => expect(run('teep').steps).toBe(0));
  it('goes idle after 1.5 s without steps', () => {
    const d = new StepDetector();
    for (const f of synth('walk', { seconds: 2 })) d.update(normalizeFrame(f, 200));
    let g = ''; for (const f of synth('stance', { t0: 2100, seconds: 2 })) g = d.update(normalizeFrame(f, 200)).gait;
    expect(g).toBe('idle');
  });
});
