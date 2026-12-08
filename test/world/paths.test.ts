import { TEMPLE_PATHS, Walker, WALK_SPEED, JOG_SPEED } from '../../src/world/paths';

describe('Walker', () => {
  it('walks from the gate and stops at the fork', () => {
    const w = new Walker(TEMPLE_PATHS, 'gate');
    w.advance(1000);
    expect(w.atFork()).toEqual({ left: 'muay-thai-hall', right: 'boxing-hall' });
    expect(w.position()).toEqual(TEMPLE_PATHS.nodes.fork.pos);
    expect(w.arrived()).toBeNull();
  });
  it('choosing left then walking reaches the Muay Thai hall', () => {
    const w = new Walker(TEMPLE_PATHS, 'gate'); w.advance(1000); w.choose('left'); w.advance(1000);
    expect(w.arrived()).toBe('muay-thai-hall');
  });
  it('choosing right reaches the Boxing hall', () => {
    const w = new Walker(TEMPLE_PATHS, 'gate'); w.advance(1000); w.choose('right'); w.advance(1000);
    expect(w.arrived()).toBe('boxing-hall');
  });
  it('moves partially along an edge and faces along it', () => {
    const w = new Walker(TEMPLE_PATHS, 'gate'); w.advance(5);
    expect(w.position()[2]).toBeCloseTo(-5);
    expect(w.heading()).toBeCloseTo(Math.PI); // facing -z
  });
  it('turning around at a hall leads back to a fork offering the courtyard and the other hall', () => {
    const w = new Walker(TEMPLE_PATHS, 'gate'); w.advance(1000); w.choose('left'); w.advance(1000);
    w.turnAround(); w.advance(1000);
    const f = w.atFork()!;
    expect([f.left, f.right].sort()).toEqual(['boxing-hall', 'courtyard']);
  });
  it('ignores choose when not at a fork', () => {
    const w = new Walker(TEMPLE_PATHS, 'gate'); w.choose('left'); w.advance(1); expect(w.position()[2]).toBeCloseTo(-1);
  });
  it('speeds: walk 1.2 m/s, jog 2.5 m/s', () => { expect(WALK_SPEED).toBe(1.2); expect(JOG_SPEED).toBe(2.5); });
});

describe('Walker toward', () => {
  it('starting at the courtyard toward the fork reaches the fork', () => {
    const w = new Walker(TEMPLE_PATHS, 'courtyard', 'fork'); w.advance(1000);
    expect(w.atFork()).not.toBeNull();
  });
});
