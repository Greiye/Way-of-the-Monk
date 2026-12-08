import { BOXING } from './boxing';
import { MUAY_THAI } from './muayThai';
import type { StyleId, StylePack } from './types';

export const STYLES: Record<StyleId, StylePack> = { 'muay-thai': MUAY_THAI, boxing: BOXING };
export const getStyle = (id: StyleId): StylePack => STYLES[id];
export * from './types';
