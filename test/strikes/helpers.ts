import { calibrate } from '../../src/camera/calibrate';
import { StrikeSegmenter, type StrikeWindow } from '../../src/strikes/segmenter';
import type { Stance, ViewId, Calibration } from '../../src/pose/types';
import { synth, type SynthSeq, type SynthOpts } from '../fixtures/synth';

export function cal(view: ViewId, stance: Stance = 'orthodox'): Calibration {
  return calibrate(synth('stance', { view, stance }), view);
}

/** Runs a sequence (after 1 s of stance) through a segmenter on `views[0]`; other views are buffered. */
export function windows(seq: SynthSeq, views: ViewId[] = ['front'], opts: SynthOpts = {}): { wins: StrikeWindow[]; cal: Calibration; cals: Record<string, Calibration> } {
  const stance = opts.stance ?? 'orthodox';
  const cals: Record<string, Calibration> = {};
  views.forEach((v) => (cals[v] = cal(v, stance)));
  const seg = new StrikeSegmenter(cals[views[0]]);
  const wins: StrikeWindow[] = [];
  const mv = views.map((v) => synth(seq, { ...opts, view: v, stance, t0: 1000 + 1000 / 30 }));
  // 1 s holding the sequence's first pose, so there is no pose jump at the seam
  const pre = mv.map((fr) => Array.from({ length: 31 }, (_, i) => ({ ...fr[0], t: (i * 1000) / 30 })));
  for (const list of [pre, mv]) {
    for (let i = 0; i < list[0].length; i++) {
      for (const fr of list) { const w = seg.push(fr[i]); if (w) wins.push(w); }
    }
  }
  return { wins, cal: cals[views[0]], cals };
}
