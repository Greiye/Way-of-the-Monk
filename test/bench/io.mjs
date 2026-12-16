// File and environment access for the pose benchmark test. Plain JS so the TypeScript sources
// need no Node typings; types are in io.d.mts. Paths are relative to the repository root.
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

const abs = (p) => resolve(process.cwd(), p);

export const env = (name) => process.env[name] || undefined;

export function readJson(path) {
  return existsSync(abs(path)) ? JSON.parse(readFileSync(abs(path), 'utf8')) : null;
}

export function listJson(dir) {
  if (!existsSync(abs(dir))) return [];
  return readdirSync(abs(dir)).filter((f) => f.endsWith('.json')).sort()
    .map((f) => JSON.parse(readFileSync(join(abs(dir), f), 'utf8')));
}

export function writeText(path, text) {
  mkdirSync(dirname(abs(path)), { recursive: true });
  writeFileSync(abs(path), text);
}

/** Adds markdown to the GitHub Actions job summary when running in Actions. */
export function appendSummary(markdown) {
  const file = process.env.GITHUB_STEP_SUMMARY;
  if (file) appendFileSync(file, markdown + '\n');
}
