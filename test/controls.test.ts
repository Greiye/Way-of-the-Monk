import { fromKeys, fromPad, IntentReader } from '../src/input/controls';

const pad = (axes: number[], pressed: number[] = [], rt = 0) => ({
  axes, buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: pressed.includes(i), value: i === 7 ? rt : pressed.includes(i) ? 1 : 0 })),
});

describe('keyboard mapping', () => {
  it('W walks, Shift+W runs, arrows work too', () => {
    expect(fromKeys(new Set(['KeyW'])).move).toBe(1);
    expect(fromKeys(new Set(['KeyW', 'ShiftLeft'])).move).toBe(2);
    expect(fromKeys(new Set(['ArrowUp'])).move).toBe(1);
    expect(fromKeys(new Set()).move).toBe(0);
  });
  it('A/D choose, S turns back, number keys pick actions', () => {
    const k = fromKeys(new Set(['KeyA', 'KeyS', 'Digit2']));
    expect(k).toMatchObject({ left: true, right: false, back: true, action2: true });
    expect(fromKeys(new Set(['KeyR'])).ritual).toBe(true);
  });
});

describe('gamepad mapping', () => {
  it('stick forward walks, full stick or RT runs, dead zone ignored', () => {
    expect(fromPad(pad([0, -0.5])).move).toBe(1);
    expect(fromPad(pad([0, -1])).move).toBe(2);
    expect(fromPad(pad([0, -0.5], [], 1)).move).toBe(2);
    expect(fromPad(pad([0.1, -0.2])).move).toBe(0);
  });
  it('d-pad and buttons', () => {
    expect(fromPad(pad([0, 0], [12])).move).toBe(1);
    expect(fromPad(pad([0, 0], [14])).left).toBe(true);
    expect(fromPad(pad([0, 0], [0, 2])).confirm).toBe(true);
    expect(fromPad(null).move).toBe(0);
  });
});

describe('IntentReader', () => {
  it('fires choices once per press but keeps movement continuous', () => {
    const r = new IntentReader();
    const held = fromKeys(new Set(['KeyW', 'KeyA']));
    expect(r.read(held)).toMatchObject({ move: 1, left: true });
    expect(r.read(held)).toMatchObject({ move: 1, left: false });
    r.read(fromKeys(new Set()));
    expect(r.read(held).left).toBe(true);
  });
});
