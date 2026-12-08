import { HoldScorer, HOLDS } from '../src/stretch/holds';
import { Fight } from '../src/game/combat';
import { TrainingPipeline } from '../src/game/pipeline';
import { calibrate, unifyStance } from '../src/camera/calibrate';
import { loadProgress, defaultProgress, KEY } from '../src/game/progress';
import { FrameGate } from '../src/app/frameGate';
import { getStyle } from '../src/styles';
import { L } from '../src/pose/types';
import { normalizeFrame } from '../src/pose/geometry';
import { synth } from './fixtures/synth';
import { cal } from './strikes/helpers';

describe('review fix 1: hold timer ignores gaps', () => {
  it('a 20 s gap in frames does not count as held time', () => {
    const s = new HoldScorer(HOLDS.squat, cal('front'));
    const fr = synth('squat-hold', { seconds: 32 });
    let last;
    for (const f of fr.slice(0, 150)) last = s.update(f);           // ~1 s standing + ~4 s held
    for (const f of fr.slice(750)) last = s.update(f);              // frames resume 20 s later
    expect(last!.heldS).toBeLessThan(15); // ~4 s + ~9 s held; the 20 s gap would make it ~33
    expect(last!.done).toBe(false);
  });
});

describe('review fix 2: fight resumes cleanly after a pause', () => {
  it('a pause during a telegraph cancels the attack instead of landing it unwarned', () => {
    const f = new Fight({ opponent: { name: 'x', hp: 50, attackEveryMs: 3000, telegraphMs: 800, damage: 10 }, playerHp: 100 });
    f.tick(0); f.onPose(normalizeFrame(synth('guard-drop-jab')[18], 200), 0);
    expect(f.tick(3000).phase).toBe('telegraph');
    f.resume(60000);
    const s = f.tick(60010);
    expect(s.phase).toBe('idle'); expect(s.playerHp).toBe(100);
    expect(f.tick(62000).phase).toBe('idle');
    expect(f.tick(63000).phase).toBe('telegraph');
  });
});

describe('review fix 3: out-of-frame strikes are not counted', () => {
  it('a low-visibility roundhouse gives a step-back cue but no attempt', () => {
    const p = new TrainingPipeline({ cfg: { mode: 'one', placement: 'front', deviceId: 'a' }, cals: { front: cal('front') }, style: getStyle('muay-thai'), coaching: 'live' });
    const out = [];
    for (const f of [...synth('stance', { seconds: 1 }), ...synth('roundhouse', { dropLimb: 'rightLeg', t0: 1034 })]) out.push(...p.push(f));
    expect(out).toHaveLength(1);
    expect(out[0].counted).toBe(false);
    expect(out[0].evaluation.cue).toBe("Step back — I can't see your legs");
    expect(p.attempts).toHaveLength(0);
  });
});

describe('review fix 5: duplicate video frames are skipped', () => {
  it('only new currentTime values pass', () => {
    const g = new FrameGate();
    expect([0.1, 0.1, 0.133, 0.133, 0.166].map((t) => g.isNew(t))).toEqual([true, false, true, false, true]);
  });
});

describe('review fix 6: one stance for all cameras', () => {
  it('prefers the side view stance and writes it to every calibration', () => {
    const front = { ...cal('front'), stance: 'southpaw' as const };
    const side = cal('side');
    const u = unifyStance({ front, side });
    expect(u.front!.stance).toBe('orthodox'); expect(u.side!.stance).toBe('orthodox');
  });
  it('front calibration tolerates depth (z) jitter of 0.3 torso', () => {
    let k = 1; const fr = synth('stance', { view: 'front' }).map((f) => ({ ...f, lm: f.lm.map((p) => ({ ...p, z: p.z + ((k = (k * 7919) % 101) / 101 - 0.5) * 2 * 60 })) }));
    expect(() => calibrate(fr, 'front')).not.toThrow();
  });
});

describe('review fix 7: side calibration tolerates the occluded far side', () => {
  it('calibrates with the far shoulder, hip and ankle hidden', () => {
    const far = [L.rShoulder, L.rHip, L.rAnkle, L.rKnee, L.rHeel, L.rFoot];
    const fr = synth('stance', { view: 'side' }).map((f) => ({ ...f, vis: f.vis.map((v, i) => (far.includes(i as never) ? 0.2 : v)) }));
    expect(() => calibrate(fr, 'side')).not.toThrow();
  });
});

describe('review fix 9: semantically bad saves reset', () => {
  const mem = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) }; };
  it('unknown rank id resets', () => {
    const s = mem(); const p = defaultProgress(); (p.rank as Record<string, string>)['muay-thai'] = 'purple'; s.setItem(KEY, JSON.stringify(p));
    expect(loadProgress(s).warning).toBe('reset-corrupt');
  });
  it('bad history entries are dropped', () => {
    const s = mem(); const p = { ...defaultProgress(), history: [null, { date: 'x', perMove: { jab: 0.5 } }, { date: 'y' }] }; s.setItem(KEY, JSON.stringify(p));
    expect(loadProgress(s).progress.history).toEqual([{ date: 'x', perMove: { jab: 0.5 } }]);
  });
});
