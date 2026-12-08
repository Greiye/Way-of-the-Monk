import type { StyleId } from '../styles/types';

export type Vec3T = [number, number, number];
export type PathGraph = { nodes: Record<string, { pos: Vec3T; hall?: StyleId | 'ritual' }>; edges: [string, string][] };
export const WALK_SPEED = 1.2;
export const JOG_SPEED = 2.5;

export const TEMPLE_PATHS: PathGraph = {
  nodes: {
    gate: { pos: [0, 0, 0] },
    courtyard: { pos: [0, 0, -15], hall: 'ritual' },
    fork: { pos: [0, 0, -30] },
    'muay-thai-hall': { pos: [-16, 0, -46], hall: 'muay-thai' },
    'boxing-hall': { pos: [16, 0, -46], hall: 'boxing' },
  },
  edges: [['gate', 'courtyard'], ['courtyard', 'fork'], ['fork', 'muay-thai-hall'], ['fork', 'boxing-hall']],
};

/** Moves along the path graph; stops at forks until a direction is chosen. */
export class Walker {
  private from: string;
  private to: string | null;
  private along = 0;

  constructor(private g: PathGraph, start: string, toward?: string) {
    this.from = start;
    this.to = toward ?? this.onward(start, null)[0] ?? null;
  }

  private neighbours(n: string) {
    return this.g.edges.flatMap(([a, b]) => (a === n ? [b] : b === n ? [a] : []));
  }
  private onward(n: string, cameFrom: string | null) { return this.neighbours(n).filter((x) => x !== cameFrom); }
  private len(a: string, b: string) {
    const p = this.g.nodes[a].pos, q = this.g.nodes[b].pos;
    return Math.hypot(q[0] - p[0], q[2] - p[2]);
  }

  advance(metres: number): void {
    let m = metres;
    while (m > 0 && this.to) {
      const L = this.len(this.from, this.to);
      if (this.along + m < L) { this.along += m; return; }
      m -= L - this.along;
      const prev = this.from;
      this.from = this.to; this.along = 0;
      const next = this.onward(this.from, prev);
      this.cameFrom = prev;
      this.to = next.length === 1 ? next[0] : null;
    }
  }
  private cameFrom: string | null = null;

  /** At a node with two onward paths, which is left and which is right (relative to travel). */
  atFork(): { left: string; right: string } | null {
    if (this.to || !this.cameFrom) return null;
    const opts = this.onward(this.from, this.cameFrom);
    if (opts.length < 2) return null;
    const p = this.g.nodes[this.from].pos, c = this.g.nodes[this.cameFrom].pos;
    const d = [p[0] - c[0], p[2] - c[2]];
    const cross = (o: string) => { const q = this.g.nodes[o].pos; const v = [q[0] - p[0], q[2] - p[2]]; return (d[1] * v[0] - d[0] * v[1]) / Math.hypot(v[0], v[1]); };
    const sorted = [...opts].sort((a, b) => cross(b) - cross(a));
    return { left: sorted[0], right: sorted[sorted.length - 1] };
  }

  choose(dir: 'left' | 'right'): void {
    const f = this.atFork();
    if (f) this.to = f[dir];
  }

  turnAround(): void {
    if (this.to) { const L = this.len(this.from, this.to); [this.from, this.to] = [this.to, this.from]; this.along = L - this.along; return; }
    if (this.cameFrom) { this.to = this.cameFrom; this.cameFrom = null; }
  }

  position(): Vec3T {
    const p = this.g.nodes[this.from].pos;
    if (!this.to) return p;
    const q = this.g.nodes[this.to].pos, L = this.len(this.from, this.to), u = this.along / L;
    return [p[0] + (q[0] - p[0]) * u, 0, p[2] + (q[2] - p[2]) * u];
  }

  /** Yaw in radians (three.js: 0 faces +z, π faces −z). */
  heading(): number {
    const a = this.to ? this.from : this.cameFrom, b = this.to ?? this.from;
    if (!a) return Math.PI;
    const p = this.g.nodes[a].pos, q = this.g.nodes[b].pos;
    return Math.atan2(q[0] - p[0], q[2] - p[2]);
  }

  arrived(): string | null {
    if (this.to) return null;
    const n = this.g.nodes[this.from];
    return n.hall && n.hall !== 'ritual' && this.onward(this.from, this.cameFrom).length === 0 ? this.from : null;
  }
}
