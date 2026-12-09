import { calibrate, CalibrationError } from '../src/camera/calibrate';
import type { CameraConfig } from '../src/camera/config';
import { framingStatus } from '../src/camera/framing';
import { evaluateStrike } from '../src/form/evaluate';
import { TrainingPipeline } from '../src/game/pipeline';
import { ArmSwingDetector } from '../src/motion/steps';
import { normalizeFrame } from '../src/pose/geometry';
import type { PoseFrame } from '../src/pose/types';
import { SIM_FRAME, synth, type SynthSeq } from '../src/sim/synth';
import { HoldScorer, ritualFor, UPPER_RITUAL } from '../src/stretch/holds';
import { StrikeSegmenter } from '../src/strikes/segmenter';
import { examAvailable, movesFor, STYLES } from '../src/styles';
import { withStandingLegs } from '../src/world/poses';

const upper = (seq: SynthSeq, o: Parameters<typeof synth>[1] = {}) => synth(seq, { upperOnly: true, ...o });
const cfg: CameraConfig = { mode: 'one', placement: 'front', deviceId: 'x', body: 'upper' };
const cal = () => calibrate(upper('stance'), 'front', 'upper');

describe('upper-body framing', () => {
  it('is in frame from head to hips without legs', () => {
    expect(framingStatus(upper('stance')[0], SIM_FRAME.w, SIM_FRAME.h, 'upper').ok).toBe(true);
  });
  it('still asks full-body mode for feet', () => {
    expect(framingStatus(upper('stance')[0], SIM_FRAME.w, SIM_FRAME.h, 'full').issue).toBe('feet');
  });
  it('asks to step back when hips are missing', () => {
    const f = upper('stance')[0]; f.vis[23] = 0.1; f.vis[24] = 0.1;
    expect(framingStatus(f, SIM_FRAME.w, SIM_FRAME.h, 'upper').message).toMatch(/hips/);
  });
});

describe('upper-body calibration', () => {
  it('calibrates without legs and finds orthodox from the lead hand', () => {
    expect(cal().stance).toBe('orthodox');
  });
  it('finds southpaw from the lead hand', () => {
    expect(calibrate(upper('stance', { stance: 'southpaw' }), 'front', 'upper').stance).toBe('southpaw');
  });
  it('full-body calibration still requires feet', () => {
    expect(() => calibrate(upper('stance'), 'front', 'full')).toThrow(CalibrationError);
  });
});

describe('arm-pump locomotion', () => {
  const run = (frames: PoseFrame[]) => {
    const d = new ArmSwingDetector(), c = cal();
    let st = d.update(normalizeFrame(frames[0], c.torso));
    for (const f of frames) st = d.update(normalizeFrame(f, c.torso));
    return st;
  };
  it('counts steps from pumping arms', () => {
    expect(run(upper('arm-pump')).steps).toBeGreaterThanOrEqual(5);
  });
  it('counts nothing while holding stance', () => {
    expect(run(upper('stance')).steps).toBe(0);
  });
});

describe('upper-body moves and checks', () => {
  it('drops kicks from the move list', () => {
    expect(movesFor(STYLES['muay-thai'], 'upper')).toEqual(['jab', 'cross', 'hook', 'uppercut']);
    expect(movesFor(STYLES['muay-thai'], 'full')).toContain('roundhouse');
  });
  it('locks exams that need kicks', () => {
    expect(examAvailable(STYLES['muay-thai'].exam.white, 'upper')).toBe(false);
    expect(examAvailable(STYLES.boxing.exam.novice, 'upper')).toBe(true);
  });
  it('marks leg-based checks as needing full body', () => {
    const c = cal(), seg = new StrikeSegmenter(c);
    let w = null;
    for (const f of upper('uppercut')) w = seg.push(f) ?? w;
    expect(w).not.toBeNull();
    const ev = evaluateStrike(w!, 'uppercut', cfg, { front: c });
    expect(ev.results.find((r) => r.id === 'uppercut-dip')).toMatchObject({ status: 'unavailable', cue: 'needs full body' });
    expect(ev.results.find((r) => r.id === 'guard')!.status).not.toBe('unavailable');
  });
  it('the pipeline scores punches and ignores kicks', () => {
    const c = cal();
    const p = new TrainingPipeline({ cfg, cals: { front: c }, style: STYLES['muay-thai'], coaching: 'review' });
    const run = (seq: SynthSeq, t0: number) => upper(seq, { t0 }).flatMap((f) => p.push(f));
    expect(run('jab', 0).filter((e) => e.counted).map((e) => e.attempt.move)).toEqual(['jab']);
    expect(run('roundhouse', 5000)).toEqual([]);
  });
});

describe('upper-body ritual', () => {
  it('uses upper-body holds only', () => {
    expect(ritualFor('upper')).toBe(UPPER_RITUAL);
    expect(UPPER_RITUAL.map((h) => h.id)).toEqual(['reach', 'shoulder', 'shoulder', 'side-bend', 'side-bend']);
  });
  const seqFor: Record<string, [SynthSeq, 'orthodox' | 'southpaw']> = {
    reach: ['reach-hold', 'orthodox'], 'shoulder-left': ['shoulder-hold', 'orthodox'], 'shoulder-right': ['shoulder-hold', 'southpaw'],
    'side-bend-left': ['side-bend-hold', 'orthodox'], 'side-bend-right': ['side-bend-hold', 'southpaw'],
  };
  for (const view of ['front', '45'] as const) for (const spec of UPPER_RITUAL) {
    const key = spec.side ? `${spec.id}-${spec.side}` : spec.id;
    it(`${key} (${view}): in pose on its stretch, not in stance`, () => {
      const [seq, stance] = seqFor[key];
      const c = calibrate(upper('stance', { view }), view, 'upper');
      const s = new HoldScorer(spec, c);
      const st = upper(seq, { stance, seconds: 3, view }).map((f) => s.update(f));
      expect(st.some((x) => x.inPose && x.depth > 0.3)).toBe(true);
      for (const st2 of ['orthodox', 'southpaw'] as const) {
        const s2 = new HoldScorer(spec, c);
        expect(upper('stance', { view, stance: st2 }).map((f) => s2.update(f)).some((x) => x.inPose)).toBe(false);
      }
    });
  }
  it('the opposite side does not count', () => {
    const s = new HoldScorer(UPPER_RITUAL[2], cal()); // shoulder-right
    expect(upper('shoulder-hold', { seconds: 3 }).map((f) => s.update(f)).some((x) => x.inPose)).toBe(false);
  });
});

describe('avatar legs in upper-body mode', () => {
  it('replaces untracked legs with a standing stance', () => {
    const c = cal();
    const f = withStandingLegs(normalizeFrame(upper('stance')[0], c.torso));
    expect(f.lm[27].y).toBeGreaterThan(0.8);
    expect(f.lm[27].y).toBeLessThan(1.2);
    expect(f.vis[27]).toBe(1);
  });
});
