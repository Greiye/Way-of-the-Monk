import { EXAM_MIN_FORM, EXAM_REPS } from '../config/thresholds';
import type { StylePack } from './types';

const band = (id: string, name: string, color: string) => ({ id, name: `${name} prajied`, color });

export const MUAY_THAI: StylePack = {
  id: 'muay-thai', name: 'Muay Thai', master: 'Kru Anan', hall: 'Hall of Eight Limbs',
  moves: ['jab', 'cross', 'hook', 'uppercut', 'roundhouse', 'teep'],
  ranks: [
    band('white', 'White', '#f4f1ea'), band('yellow', 'Yellow', '#e8c547'), band('yellow-white', 'Yellow-White', '#efe08f'),
    band('green', 'Green', '#3f8f4f'), band('green-white', 'Green-White', '#8cc79a'), band('blue', 'Blue', '#2f5fa8'),
    band('blue-white', 'Blue-White', '#8fb0de'), band('brown', 'Brown', '#7a4b2a'), band('brown-white', 'Brown-White', '#b89478'),
    band('red', 'Red', '#b5322b'), band('red-white', 'Red-White', '#dc8a85'), band('red-silver', 'Red-Silver', '#c0c0c8'),
  ],
  exam: { white: { moves: ['jab', 'cross', 'roundhouse', 'teep'], reps: EXAM_REPS, minForm: EXAM_MIN_FORM, sparringOpponent: 'Senior student Lek' } },
};
