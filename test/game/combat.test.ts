import { Fight } from '../../src/game/combat';
import { normalizeFrame } from '../../src/pose/geometry';
import { synth } from '../fixtures/synth';

const opp = { name: 'Lek', hp: 50, attackEveryMs: 3000, telegraphMs: 800, damage: 10 };
const guardUp = normalizeFrame(synth('stance')[0], 200);
const guardDown = normalizeFrame(synth('guard-drop-jab')[18], 200); // rear hand dropped near peak
const slipped = normalizeFrame(synth('slip')[17], 200);

describe('Fight damage', () => {
  it('perfect cross deals 6; zero-form cross deals 1.5', () => {
    const f = new Fight({ opponent: opp, playerHp: 100 }); f.tick(0);
    f.onStrike('cross', 1, 100); expect(f.tick(100).oppHp).toBe(44);
    f.onStrike('cross', 0, 200); expect(f.tick(200).oppHp).toBe(42.5);
  });
  it('slip deals no damage', () => {
    const f = new Fight({ opponent: opp, playerHp: 100 }); f.tick(0); f.onStrike('slip', 1, 10); expect(f.tick(10).oppHp).toBe(50);
  });
});

describe('Fight defence', () => {
  function attackWith(pose: typeof guardUp, slipDuringTelegraph = false) {
    const f = new Fight({ opponent: opp, playerHp: 100 });
    f.tick(0); f.onPose(guardUp, 0);
    expect(f.tick(3000).phase).toBe('telegraph');
    if (slipDuringTelegraph) f.onStrike('slip', 1, 3300);
    f.onPose(pose, 3790);
    return f.tick(3800);
  }
  it('no guard takes full damage', () => { const s = attackWith(guardDown); expect(s.playerHp).toBe(90); expect(s.lastEvent).toBe('hit'); });
  it('guard up takes 25%', () => { const s = attackWith(guardUp); expect(s.playerHp).toBe(97.5); expect(s.lastEvent).toBe('blocked'); });
  it('slipping during the telegraph evades', () => { const s = attackWith(guardDown, true); expect(s.playerHp).toBe(100); expect(s.lastEvent).toBe('evaded'); });
  it('head off the centre line at impact evades', () => { const s = attackWith(slipped); expect(s.playerHp).toBe(100); expect(s.lastEvent).toBe('evaded'); });
});

describe('Fight end', () => {
  it('opponent at 0 hp ends the fight with player winning', () => {
    const f = new Fight({ opponent: { ...opp, hp: 10 }, playerHp: 100 }); f.tick(0);
    f.onStrike('roundhouse', 1, 50);
    expect(f.tick(60)).toMatchObject({ phase: 'over', winner: 'player' });
  });
  it('player at 0 hp loses', () => {
    const f = new Fight({ opponent: { ...opp, damage: 200 }, playerHp: 100 }); f.tick(0); f.onPose(guardDown, 0);
    f.tick(3000); expect(f.tick(3800)).toMatchObject({ phase: 'over', winner: 'opponent' });
  });
  it('strikes after the end change nothing', () => {
    const f = new Fight({ opponent: { ...opp, hp: 1 }, playerHp: 100 }); f.tick(0);
    f.onStrike('jab', 1, 1); f.tick(2); f.onStrike('jab', 1, 3); expect(f.tick(4).oppHp).toBe(-3);
  });
});

describe('dummy', () => {
  it('never attacks, never dies, tallies damage', () => {
    const f = new Fight({ opponent: opp, playerHp: 100, dummy: true }); f.tick(0);
    for (let i = 0; i < 30; i++) f.onStrike('roundhouse', 1, i * 100);
    const s = f.tick(20000);
    expect(s.phase).toBe('idle'); expect(s.playerHp).toBe(100); expect(s.damageDealt).toBe(300);
  });
});
