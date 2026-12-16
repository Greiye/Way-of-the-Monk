export function env(name: string): string | undefined;
export function readJson(path: string): unknown;
export function listJson(dir: string): unknown[];
export function writeText(path: string, text: string): void;
export function appendSummary(markdown: string): void;
