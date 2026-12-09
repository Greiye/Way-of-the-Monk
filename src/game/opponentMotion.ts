/** Where the sparring opponent stands, relative to the player's line (metres). */
export type OppPlacement = { lateral: number; distance: number; bob: number; lean: number };

export const OPP_RANGE = { near: 1.05, far: 1.7 };

/**
 * Boxer-style footwork: a constant bounce, slow circling side to side, drifting in and out of range;
 * steps in during the telegraph, lunges on the attack, then backs out.
 * `phaseMs` = time since the current fight phase began.
 */
export function opponentPlacement(t: number, phase: 'idle' | 'telegraph' | 'attack' | 'over', phaseMs: number, playerLateral = 0): OppPlacement {
  const s = t / 1000;
  const bob = Math.abs(Math.sin(s * Math.PI * 2.2)) * 0.04;
  const circle = Math.sin(s * 0.9) * 0.45 + Math.sin(s * 0.37) * 0.2;
  const inOut = (Math.sin(s * 0.7 + 1) + 1) / 2; // 0..1
  let distance = OPP_RANGE.far - inOut * (OPP_RANGE.far - OPP_RANGE.near - 0.15);
  let lean = 0;
  // the opponent tracks the player's sideways steps, a little late
  let lateral = circle * 0.6 + playerLateral * 0.5;
  if (phase === 'telegraph') {
    const u = Math.min(1, phaseMs / 600);
    distance += (OPP_RANGE.near - distance) * u;
    lateral += (playerLateral - lateral) * u * 0.6;
    lean = -0.1 * u;
  } else if (phase === 'attack') {
    distance = OPP_RANGE.near - 0.1; lean = 0.25;
  }
  return { lateral, distance: Math.max(OPP_RANGE.near - 0.1, Math.min(OPP_RANGE.far, distance)), bob, lean };
}

/** Very slow camera sway: 10 s drifting left, 10 s drifting right. Returns -1..1. */
export const sway = (t: number, periodMs = 20000) => Math.sin((t / periodMs) * Math.PI * 2);
