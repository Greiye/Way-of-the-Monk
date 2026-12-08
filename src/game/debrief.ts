import type { CheckId, MoveId } from '../form/types';
import { MOVE_NAMES } from '../styles/types';
import type { Attempt } from './coach';
import { COACH_TEXT, DRILLS, PRIORITY, WEIGHT } from './coachText';
import type { DebriefSummary } from './progress';

export type Fix = { check: CheckId; move: MoveId; fails: number; of: number; text: string; drill: string; worst: Attempt; best: Attempt };
export type Debrief = {
  fixes: Fix[];
  perMove: Partial<Record<MoveId, { count: number; avg: number }>>;
  strengths: { check: CheckId; move: MoveId; rate: number }[];
  trend?: Partial<Record<MoveId, number>>;
  summary: DebriefSummary;
};

const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
const plural = (m: MoveId) => (m === 'slip' ? 'slips' : `${MOVE_NAMES[m]}s`);

export function buildDebrief(attempts: Attempt[], prev?: DebriefSummary, date = new Date().toISOString().slice(0, 10)): Debrief {
  const perMove: Debrief['perMove'] = {};
  const byMove = new Map<MoveId, Attempt[]>();
  for (const a of attempts) byMove.set(a.move, [...(byMove.get(a.move) ?? []), a]);
  for (const [m, list] of byMove) perMove[m] = { count: list.length, avg: list.reduce((s, a) => s + a.score, 0) / list.length };

  const stats = new Map<string, { move: MoveId; check: CheckId; fails: number; passes: number; of: number }>();
  for (const a of attempts) for (const r of a.results) {
    if (r.status !== 'pass' && r.status !== 'warn' && r.status !== 'fail') continue;
    const k = `${a.move}|${r.id}`;
    const s = stats.get(k) ?? { move: a.move, check: r.id, fails: 0, passes: 0, of: 0 };
    s.of++; if (r.status === 'fail') s.fails++; if (r.status === 'pass') s.passes++;
    stats.set(k, s);
  }

  const fixes: Fix[] = [...stats.values()]
    .filter((s) => s.of >= 3 && s.fails > 0)
    .sort((a, b) => (b.fails / b.of) * WEIGHT[PRIORITY[b.check]] - (a.fails / a.of) * WEIGHT[PRIORITY[a.check]])
    .slice(0, 3)
    .map((s) => {
      const list = byMove.get(s.move)!;
      return {
        check: s.check, move: s.move, fails: s.fails, of: s.of,
        text: `${cap(COACH_TEXT[s.check].fault)} on the ${MOVE_NAMES[s.move]} — ${s.fails} of ${s.of} ${plural(s.move)}. ${COACH_TEXT[s.check].fix}`,
        drill: DRILLS[s.check],
        worst: list.reduce((w, a) => (a.score < w.score ? a : w)),
        best: list.reduce((b, a) => (a.score > b.score ? a : b)),
      };
    });

  const strengths = [...stats.values()].filter((s) => s.of >= 5 && s.passes / s.of >= 0.9).map((s) => ({ check: s.check, move: s.move, rate: s.passes / s.of }));

  const summary: DebriefSummary = { date, perMove: Object.fromEntries(Object.entries(perMove).map(([m, v]) => [m, v!.avg])) };
  let trend: Debrief['trend'];
  if (prev) {
    trend = {};
    for (const [m, v] of Object.entries(perMove) as [MoveId, { avg: number }][]) if (prev.perMove[m] !== undefined) trend[m] = v.avg - prev.perMove[m]!;
  }
  return { fixes, perMove, strengths, trend, summary };
}
