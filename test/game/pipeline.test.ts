import { TrainingPipeline } from '../../src/game/pipeline';
import { getStyle } from '../../src/styles';
import type { CameraConfig } from '../../src/camera/config';
import { synth, type SynthSeq } from '../fixtures/synth';
import { cal } from '../strikes/helpers';

const FRONT: CameraConfig = { mode: 'one', placement: 'front', deviceId: 'a' };

function feed(p: TrainingPipeline, seqs: SynthSeq[]) {
  const out = [];
  let t = 0;
  for (const s of ['stance' as SynthSeq, ...seqs]) {
    const fr = synth(s, { t0: t, seconds: 1 });
    for (const f of fr) out.push(...p.push(f));
    t = fr[fr.length - 1].t + 1000 / 30;
  }
  return out;
}

describe('TrainingPipeline', () => {
  it('turns a jab into a scored attempt', () => {
    const p = new TrainingPipeline({ cfg: FRONT, cals: { front: cal('front') }, style: getStyle('boxing'), coaching: 'review' });
    const ev = feed(p, ['jab']);
    expect(ev).toHaveLength(1);
    expect(ev[0].attempt.move).toBe('jab');
    expect(ev[0].attempt.score).toBe(1);
    expect(p.attempts).toHaveLength(1);
  });

  it('ignores moves the style does not teach (roundhouse in boxing)', () => {
    const p = new TrainingPipeline({ cfg: FRONT, cals: { front: cal('front') }, style: getStyle('boxing'), coaching: 'review' });
    expect(feed(p, ['roundhouse'])).toEqual([]);
  });

  it('live coach calls a repeated dropped guard; review mode stays silent', () => {
    const seqs: SynthSeq[] = ['guard-drop-jab', 'guard-drop-jab', 'guard-drop-jab', 'guard-drop-jab'];
    const live = new TrainingPipeline({ cfg: FRONT, cals: { front: cal('front') }, style: getStyle('boxing'), coaching: 'live' });
    const lv = feed(live, seqs);
    expect(lv.map((e) => e.call?.kind ?? null)).toEqual([null, null, null, 'call']);
    expect(lv[3].call!.text).toMatch(/4 of your last 4\. Your other hand drifts about \d+ cm from your face\./);
    const rev = new TrainingPipeline({ cfg: FRONT, cals: { front: cal('front') }, style: getStyle('boxing'), coaching: 'review' });
    expect(feed(rev, seqs).every((e) => !e.call)).toBe(true);
  });

  it('debrief reflects the session', () => {
    const p = new TrainingPipeline({ cfg: FRONT, cals: { front: cal('front') }, style: getStyle('boxing'), coaching: 'review' });
    feed(p, ['guard-drop-jab', 'guard-drop-jab', 'guard-drop-jab', 'jab']);
    const d = p.debrief(undefined, '2026-12-08');
    expect(d.fixes[0]).toMatchObject({ check: 'guard', move: 'jab', fails: 3, of: 4 });
  });
});
