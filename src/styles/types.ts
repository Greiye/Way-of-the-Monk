import type { MoveId } from '../form/types';

export type StyleId = 'muay-thai' | 'boxing';
export type Rank = { id: string; name: string; color?: string };
export type Exam = { moves: MoveId[]; reps: number; minForm: number; sparringOpponent: string };
export type StylePack = { id: StyleId; name: string; master: string; hall: string; moves: MoveId[]; ranks: Rank[]; exam: Record<string, Exam> };
export const MOVE_NAMES: Record<MoveId, string> = { jab: 'jab', cross: 'cross', hook: 'hook', uppercut: 'uppercut', roundhouse: 'roundhouse', teep: 'teep', slip: 'slip' };
