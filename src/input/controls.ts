/** How the player moves around the temple. Training always uses the camera. */
export type ControlMode = 'body' | 'keyboard' | 'gamepad';
export const CONTROL_LABELS: Record<ControlMode, string> = {
  body: 'Body — walk in place (camera)',
  keyboard: 'Keyboard & mouse',
  gamepad: 'Gamepad',
};

/** One frame of intent. move: 0 idle, 1 walk, 2 run. Edge actions fire once per press. */
export type Intent = { move: 0 | 1 | 2; left: boolean; right: boolean; back: boolean; confirm: boolean; action1: boolean; action2: boolean; action3: boolean; ritual: boolean };
type Held = Omit<Intent, 'move'> & { move: 0 | 1 | 2 };
const NONE: Held = { move: 0, left: false, right: false, back: false, confirm: false, action1: false, action2: false, action3: false, ritual: false };

export function fromKeys(keys: ReadonlySet<string>): Held {
  const fwd = keys.has('KeyW') || keys.has('ArrowUp');
  const run = keys.has('ShiftLeft') || keys.has('ShiftRight');
  return {
    move: fwd ? (run ? 2 : 1) : 0,
    left: keys.has('KeyA') || keys.has('ArrowLeft'),
    right: keys.has('KeyD') || keys.has('ArrowRight'),
    back: keys.has('KeyS') || keys.has('ArrowDown'),
    confirm: keys.has('Enter') || keys.has('Space'),
    action1: keys.has('Digit1'), action2: keys.has('Digit2'), action3: keys.has('Digit3'), ritual: keys.has('KeyR'),
  };
}

export type PadLike = { axes: readonly number[]; buttons: readonly { pressed: boolean; value?: number }[] };
const DEAD = 0.35, RUN = 0.85;

/** Standard mapping: left stick / d-pad to move and choose, RT or full stick to run, A confirm, X / Y actions, B back. */
export function fromPad(p: PadLike | null): Held {
  if (!p) return NONE;
  const b = (i: number) => !!p.buttons[i]?.pressed;
  const lx = p.axes[0] ?? 0, ly = p.axes[1] ?? 0;
  const fwd = Math.max(-ly, b(12) ? 0.6 : 0); // d-pad walks; RT runs
  const rt = (p.buttons[7]?.value ?? 0) > 0.5;
  return {
    move: fwd > DEAD ? (fwd > RUN || rt ? 2 : 1) : 0,
    left: lx < -0.6 || b(14), right: lx > 0.6 || b(15), back: ly > 0.6 || b(13) || b(1),
    confirm: b(0), action1: b(2), action2: b(3), action3: false, ritual: b(2),
  };
}

/** Turns held state into per-frame intent: move is continuous, the rest fire on press. */
export class IntentReader {
  private prev: Held = NONE;
  read(now: Held): Intent {
    const edge = (k: Exclude<keyof Held, 'move'>) => now[k] && !this.prev[k];
    const out: Intent = {
      move: now.move, left: edge('left'), right: edge('right'), back: edge('back'), confirm: edge('confirm'),
      action1: edge('action1'), action2: edge('action2'), action3: edge('action3'), ritual: edge('ritual'),
    };
    this.prev = now;
    return out;
  }
}

/** Browser wiring: tracks held keys and polls the first connected gamepad. */
export class Controls {
  private keys = new Set<string>();
  private reader = new IntentReader();
  constructor(target: Window = window) {
    target.addEventListener('keydown', (e) => {
      if ((e.target as HTMLElement)?.tagName === 'SELECT' || (e.target as HTMLElement)?.tagName === 'INPUT') return;
      this.keys.add(e.code);
    });
    target.addEventListener('keyup', (e) => this.keys.delete(e.code));
    target.addEventListener('blur', () => this.keys.clear());
  }
  pad(): PadLike | null {
    const pads = navigator.getGamepads?.() ?? [];
    return pads.find((p): p is Gamepad => !!p && p.connected) ?? null;
  }
  read(mode: ControlMode): Intent {
    return this.reader.read(mode === 'gamepad' ? fromPad(this.pad()) : mode === 'keyboard' ? fromKeys(this.keys) : NONE);
  }
}
