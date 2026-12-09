import { formMultiplier, GUARD_MAX_WRIST_TO_NOSE, SLIP_MIN_HEAD_OFFSET } from '../config/thresholds';
import { dist2d } from '../pose/geometry';
import { L, type PoseFrame } from '../pose/types';
import type { MoveId } from '../form/types';

export const BASE_DAMAGE: Record<MoveId, number> = { jab: 4, cross: 6, hook: 6, uppercut: 6, roundhouse: 10, teep: 5, slip: 0 };
export const BLOCK_FACTOR = 0.25;
/** Stepping this far (metres) off the opponent's line at impact makes the attack miss. */
export const STEP_EVADE_M = 0.45;

export type Opponent = { name: string; hp: number; attackEveryMs: number; telegraphMs: number; damage: number };
export type FightEvent = 'blocked' | 'evaded' | 'hit' | 'landed';
export type FightState = {
  playerHp: number; oppHp: number; damageDealt: number;
  phase: 'idle' | 'telegraph' | 'attack' | 'over';
  winner?: 'player' | 'opponent'; lastEvent?: FightEvent;
  /** Increments on every strike that lands, for hit effects. */
  hits: number; lastHit?: { move: MoveId; damage: number };
};

/** Fight state machine. Poses are normalized frames. */
export class Fight {
  private s: FightState;
  private start: number | null = null;
  private phaseT = 0;
  private slipped = false;
  private pose: PoseFrame | null = null;
  private baseNoseX: number | null = null;
  private lateralGap = 0;

  constructor(private opts: { opponent: Opponent; playerHp: number; dummy?: boolean }) {
    this.s = { playerHp: opts.playerHp, oppHp: opts.opponent.hp, damageDealt: 0, phase: 'idle', hits: 0 };
  }

  /** Sideways distance (m) between the player and the opponent's line of attack. */
  setLateralGap(m: number): void { this.lateralGap = Math.abs(m); }

  onStrike(move: MoveId, score: number, _t: number): void {
    if (this.s.phase === 'over') return;
    if (move === 'slip') { if (this.s.phase === 'telegraph') this.slipped = true; return; }
    const dmg = BASE_DAMAGE[move] * formMultiplier(score);
    this.s.damageDealt += dmg;
    this.s.lastEvent = 'landed';
    this.s.hits++; this.s.lastHit = { move, damage: dmg };
    if (this.opts.dummy) return;
    this.s.oppHp -= dmg;
    if (this.s.oppHp <= 0) { this.s.phase = 'over'; this.s.winner = 'player'; }
  }

  onPose(f: PoseFrame, _t: number): void {
    this.pose = f;
    if (this.s.phase === 'idle') {
      const x = f.lm[L.nose].x;
      this.baseNoseX = this.baseNoseX === null ? x : this.baseNoseX + (x - this.baseNoseX) * 0.1;
    }
  }

  /** After a pause: cancel any attack in progress and restart the attack timer. */
  resume(t: number): void {
    if (this.s.phase === 'over') return;
    if (this.s.phase === 'telegraph' || this.s.phase === 'attack') this.s.phase = 'idle';
    this.phaseT = t;
    this.slipped = false;
  }

  tick(t: number): FightState {
    if (this.start === null) { this.start = t; this.phaseT = t; }
    if (this.s.phase === 'over' || this.opts.dummy) return { ...this.s };
    const o = this.opts.opponent;
    if (this.s.phase === 'idle' || this.s.phase === 'attack') {
      if (t - this.phaseT >= o.attackEveryMs) { this.s.phase = 'telegraph'; this.phaseT = t; this.slipped = false; }
      else if (this.s.phase === 'attack') this.s.phase = 'idle';
    } else if (this.s.phase === 'telegraph' && t - this.phaseT >= o.telegraphMs) {
      this.resolveAttack();
      this.s.phase = this.s.playerHp <= 0 ? 'over' : 'attack';
      if (this.s.playerHp <= 0) this.s.winner = 'opponent';
      this.phaseT = t;
    }
    return { ...this.s };
  }

  private resolveAttack() {
    const dmg = this.opts.opponent.damage;
    const f = this.pose;
    const headOff = f && this.baseNoseX !== null ? Math.abs(f.lm[L.nose].x - this.baseNoseX) : 0;
    if (this.slipped || headOff >= SLIP_MIN_HEAD_OFFSET || this.lateralGap >= STEP_EVADE_M) { this.s.lastEvent = 'evaded'; return; }
    const guard = f !== null && [L.lWrist, L.rWrist].every((w) => dist2d(f.lm[w], f.lm[L.nose]) <= GUARD_MAX_WRIST_TO_NOSE);
    if (guard) { this.s.playerHp -= dmg * BLOCK_FACTOR; this.s.lastEvent = 'blocked'; }
    else { this.s.playerHp -= dmg; this.s.lastEvent = 'hit'; }
  }
}
