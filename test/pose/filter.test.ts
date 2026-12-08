import { OneEuroFilter } from '../../src/pose/filter';

describe('OneEuroFilter', () => {
  it('returns constant input unchanged', () => {
    const f = new OneEuroFilter();
    for (let i = 0; i < 30; i++) expect(f.filter(5, i / 30)).toBeCloseTo(5);
  });
  it('lags a step input', () => {
    const f = new OneEuroFilter();
    for (let i = 0; i < 30; i++) f.filter(0, i / 30);
    const out = f.filter(10, 1);
    expect(out).toBeGreaterThan(0); expect(out).toBeLessThan(10);
  });
  it('reduces noise std by at least half', () => {
    const f = new OneEuroFilter();
    let a = 12345; const rnd = () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 - 0.5; };
    const raw: number[] = [], out: number[] = [];
    for (let i = 0; i < 300; i++) {
      const t = i / 30, clean = Math.sin(t * 0.5);
      const x = clean + rnd() * 0.4;
      raw.push(x - clean); out.push(f.filter(x, t) - clean);
    }
    const std = (a: number[]) => { const s = a.slice(30); const m = s.reduce((p, c) => p + c, 0) / s.length; return Math.sqrt(s.reduce((p, c) => p + (c - m) ** 2, 0) / s.length); };
    expect(std(out)).toBeLessThan(std(raw) * 0.5);
  });
});
