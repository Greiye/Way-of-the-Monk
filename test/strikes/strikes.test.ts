import { classifyStrike } from '../../src/strikes/classify';
import { windows } from './helpers';
import type { SynthSeq } from '../fixtures/synth';

const CASES: [SynthSeq, string, string][] = [
  ['jab', 'jab', 'lead'], ['cross', 'cross', 'rear'], ['hook', 'hook', 'lead'], ['uppercut', 'uppercut', 'rear'],
  ['roundhouse', 'roundhouse', 'rear'], ['teep', 'teep', 'lead'], ['slip', 'slip', 'lead'],
];

describe('strike segmentation + classification', () => {
  for (const view of ['front', 'side', '45'] as const) {
    for (const stance of ['orthodox', 'southpaw'] as const) {
      it.each(CASES)(`%s → %s/%s (${view}, ${stance})`, (seq, move, side) => {
        const { wins, cal } = windows(seq, [view], { stance });
        expect(wins).toHaveLength(1);
        expect(classifyStrike(wins[0], cal)).toMatchObject({ move, side });
      });
    }
  }

  it('orthodox jab uses the left wrist, southpaw the right', () => {
    expect(windows('jab', ['front']).wins[0].limb).toBe('lw');
    expect(windows('jab', ['front'], { stance: 'southpaw' }).wins[0].limb).toBe('rw');
  });

  it.each(['stance', 'walk', 'jog'] as SynthSeq[])('%s produces no windows', (seq) => {
    expect(windows(seq, ['front']).wins).toHaveLength(0);
  });

  it('collects frames from every view in two-cam mode', () => {
    const { wins } = windows('cross', ['front', 'side']);
    expect(wins).toHaveLength(1);
    expect(wins[0].frames.front!.length).toBeGreaterThan(5);
    expect(wins[0].frames.side!.length).toBeGreaterThan(5);
  });

  it('flags low visibility when the kicking leg is out of frame', () => {
    const { wins } = windows('roundhouse', ['front'], { dropLimb: 'rightLeg' });
    expect(wins[0].lowVis).toBe(true);
  });

  it('window timing is ordered', () => {
    const w = windows('jab').wins[0];
    expect(w.t0).toBeLessThan(w.tPeak); expect(w.tPeak).toBeLessThan(w.t1);
  });
});
