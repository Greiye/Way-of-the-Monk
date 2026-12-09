import type { CameraConfig } from '../camera/config';
import type { ControlMode } from '../input/controls';
import type { MoveId } from '../form/types';
import type { Stance } from '../pose/types';
import type { StyleId, StylePack } from '../styles/types';
import { STYLES } from '../styles';

export const KEY = 'temple-training/progress';
export type DebriefSummary = { date: string; perMove: Partial<Record<MoveId, number>> };
export type CoachingMode = 'live' | 'review';

export type Progress = {
  version: 1;
  coins: number;
  stepRemainder: number;
  xp: Record<StyleId, number>;
  rank: Record<StyleId, string>;
  lifetimeSteps: number;
  streak: { last: string; days: number };
  history: DebriefSummary[];
  settings: { stance: Stance; voice: boolean; coaching: CoachingMode; disclaimerAccepted: boolean; camera?: CameraConfig; preview?: boolean; control?: ControlMode };
};

export function defaultProgress(): Progress {
  return {
    version: 1, coins: 0, stepRemainder: 0, xp: { 'muay-thai': 0, boxing: 0 }, rank: { 'muay-thai': 'white', boxing: 'novice' },
    lifetimeSteps: 0, streak: { last: '', days: 0 }, history: [],
    settings: { stance: 'orthodox', voice: true, coaching: 'live', disclaimerAccepted: false },
  };
}

type Store = Pick<Storage, 'getItem' | 'setItem'>;
const isNum = (x: unknown) => typeof x === 'number' && Number.isFinite(x);

function valid(p: Record<string, any>): boolean {
  return isNum(p.coins) && isNum(p.lifetimeSteps) && p.xp && isNum(p.xp['muay-thai']) && isNum(p.xp.boxing)
    && p.rank && typeof p.rank['muay-thai'] === 'string' && typeof p.rank.boxing === 'string'
    && (Object.keys(STYLES) as StyleId[]).every((s) => STYLES[s].ranks.some((r) => r.id === p.rank[s]))
    && p.streak && typeof p.streak.last === 'string' && isNum(p.streak.days) && p.settings && typeof p.settings === 'object';
}

export function loadProgress(storage?: Store): { progress: Progress; warning?: 'reset-corrupt' | 'reset-version' } {
  let raw: string | null;
  try { raw = (storage ?? localStorage).getItem(KEY); } catch { return { progress: defaultProgress() }; }
  if (raw === null) return { progress: defaultProgress() };
  let p: any;
  try { p = JSON.parse(raw); } catch { return { progress: defaultProgress(), warning: 'reset-corrupt' }; }
  if (!p || typeof p !== 'object') return { progress: defaultProgress(), warning: 'reset-corrupt' };
  if (p.version !== 1) return { progress: defaultProgress(), warning: 'reset-version' };
  if (!valid(p)) return { progress: defaultProgress(), warning: 'reset-corrupt' };
  const d = defaultProgress();
  return {
    progress: {
      ...d, ...p,
      stepRemainder: isNum(p.stepRemainder) ? p.stepRemainder : 0,
      history: Array.isArray(p.history) ? p.history.filter((h: any) => h && typeof h === 'object' && h.perMove && typeof h.perMove === 'object') : [],
      settings: { ...d.settings, ...p.settings },
    },
  };
}

/** Returns false if storage is unavailable or full (progress then lives only for this session). */
export function saveProgress(p: Progress, storage?: Store): boolean {
  try { (storage ?? localStorage).setItem(KEY, JSON.stringify(p)); return true; } catch { return false; }
}

export function awardStrike(p: Progress, style: StyleId, score: number): void {
  p.xp[style] += Math.round(10 * score);
}

export function awardSteps(p: Progress, n: number): void {
  p.lifetimeSteps += n;
  const total = p.stepRemainder + n;
  p.coins += Math.floor(total / 50);
  p.stepRemainder = total % 50;
}

const dayNum = (d: string) => Math.round(Date.parse(`${d}T00:00:00Z`) / 86400000);
export function touchStreak(p: Progress, today: string): void {
  if (p.streak.last === today) return;
  p.streak.days = p.streak.last && dayNum(today) - dayNum(p.streak.last) === 1 ? p.streak.days + 1 : 1;
  p.streak.last = today;
}

export function addHistory(p: Progress, s: DebriefSummary): void {
  p.history = [...p.history, s].slice(-30);
}

export class ExamSession {
  private reps = new Map<MoveId, number>();
  constructor(private style: StylePack, private fromRank: string) {
    if (!style.exam[fromRank]) throw new Error(`No exam from rank ${fromRank} in ${style.id}`);
  }
  get exam() { return this.style.exam[this.fromRank]; }
  record(move: MoveId, score: number): void {
    if (!this.exam.moves.includes(move) || score < this.exam.minForm) return;
    this.reps.set(move, (this.reps.get(move) ?? 0) + 1);
  }
  repsDone(move: MoveId): number { return this.reps.get(move) ?? 0; }
  drillsPassed(): boolean { return this.exam.moves.every((m) => this.repsDone(m) >= this.exam.reps); }
  completeWithSparring(won: boolean): { passed: boolean; newRank?: string } {
    if (!won || !this.drillsPassed()) return { passed: false };
    const ids = this.style.ranks.map((r) => r.id);
    return { passed: true, newRank: ids[ids.indexOf(this.fromRank) + 1] };
  }
}
