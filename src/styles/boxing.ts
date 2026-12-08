import { EXAM_MIN_FORM, EXAM_REPS } from '../config/thresholds';
import type { StylePack } from './types';

export const BOXING: StylePack = {
  id: 'boxing', name: 'Boxing', master: 'Coach Mara', hall: 'The Ring Hall',
  moves: ['jab', 'cross', 'hook', 'uppercut', 'slip'],
  ranks: [
    { id: 'novice', name: 'Novice' }, { id: 'amateur', name: 'Amateur' },
    { id: 'contender', name: 'Contender' }, { id: 'champion', name: 'Champion' },
  ],
  exam: { novice: { moves: ['jab', 'cross', 'hook', 'uppercut', 'slip'], reps: EXAM_REPS, minForm: EXAM_MIN_FORM, sparringOpponent: 'Sparring partner Theo' } },
};
