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

describe('sparring feel', () => {
  it('stepping off the line at impact evades', async () => {
    const { Fight } = await import('../../src/game/combat');
    const f = new Fight({ opponent: { name: 'o', hp: 60, attackEveryMs: 1000, telegraphMs: 500, damage: 10 }, playerHp: 100 });
    f.setLateralGap(0.5);
    f.tick(0); f.tick(1000); const s = f.tick(1600);
    expect(s.lastEvent).toBe('evaded'); expect(s.playerHp).toBe(100);
  });
  it('a small shuffle does not evade', async () => {
    const { Fight } = await import('../../src/game/combat');
    const f = new Fight({ opponent: { name: 'o', hp: 60, attackEveryMs: 1000, telegraphMs: 500, damage: 10 }, playerHp: 100 });
    f.setLateralGap(0.2);
    f.tick(0); f.tick(1000);
    expect(f.tick(1600).lastEvent).not.toBe('evaded');
  });
  it('landed strikes are reported for hit effects', async () => {
    const { Fight } = await import('../../src/game/combat');
    const f = new Fight({ opponent: { name: 'o', hp: 60, attackEveryMs: 4000, telegraphMs: 900, damage: 8 }, playerHp: 100 });
    f.onStrike('jab', 1, 0);
    const s = f.tick(10);
    expect(s.hits).toBe(1); expect(s.lastHit).toEqual({ move: 'jab', damage: 4 }); expect(s.oppHp).toBe(56);
  });
});

describe('opponent movement', () => {
  it('moves around within range, in and out and side to side', async () => {
    const { opponentPlacement, OPP_RANGE } = await import('../../src/game/opponentMotion');
    const ps = Array.from({ length: 300 }, (_, i) => opponentPlacement(i * 100, 'idle', 0));
    const d = ps.map((p) => p.distance), lat = ps.map((p) => p.lateral);
    expect(Math.min(...d)).toBeGreaterThanOrEqual(OPP_RANGE.near - 0.1);
    expect(Math.max(...d)).toBeLessThanOrEqual(OPP_RANGE.far);
    expect(Math.max(...d) - Math.min(...d)).toBeGreaterThan(0.3);
    expect(Math.max(...lat) - Math.min(...lat)).toBeGreaterThan(0.4);
  });
  it('closes in to attack', async () => {
    const { opponentPlacement, OPP_RANGE } = await import('../../src/game/opponentMotion');
    expect(opponentPlacement(5000, 'telegraph', 700).distance).toBeCloseTo(OPP_RANGE.near, 1);
    expect(opponentPlacement(5000, 'attack', 0).distance).toBeLessThan(OPP_RANGE.near);
  });
  it('camera sway takes 10 s each way', async () => {
    const { sway } = await import('../../src/game/opponentMotion');
    expect(sway(0)).toBeCloseTo(0); expect(sway(5000)).toBeCloseTo(1); expect(sway(15000)).toBeCloseTo(-1); expect(sway(20000)).toBeCloseTo(0);
  });
});
