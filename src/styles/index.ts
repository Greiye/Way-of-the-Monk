import { BOXING } from './boxing';
import { MUAY_THAI } from './muayThai';
import type { BodyMode } from '../camera/config';
import { KICKS } from '../form/checks';
import type { MoveId } from '../form/types';
import type { Exam, StyleId, StylePack } from './types';

export const STYLES: Record<StyleId, StylePack> = { 'muay-thai': MUAY_THAI, boxing: BOXING };
export const getStyle = (id: StyleId): StylePack => STYLES[id];
export * from './types';

/** Moves a style trains in this framing (no kicks without legs in view). */
export const movesFor = (style: StylePack, body: BodyMode): MoveId[] => (body === 'upper' ? style.moves.filter((m) => !KICKS.includes(m)) : style.moves);
/** An exam can be taken only if every required move is trainable in this framing. */
export const examAvailable = (exam: Exam, body: BodyMode): boolean => body === 'full' || exam.moves.every((m) => !KICKS.includes(m));
