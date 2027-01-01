import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { changedFiles } from './git.mjs';

const PATTERNS = [
  /co-authored-by:[^\n]*(clau[d]e|anth[r]opic)/i,
  /generated (with|by) (\[?claude|claude code)/i,
  /noreply@anthropic\.com/i,
  /\u{1F916} generated/iu,
];

export const findAttribution = (text) => PATTERNS.map((re) => re.exec(text)?.[0]).filter(Boolean);

export function scanFile(path) {
  const buf = readFileSync(path);
  if (buf.length > 1_000_000 || buf.subarray(0, 8000).includes(0)) return [];
  return findAttribution(buf.toString('utf8'));
}

export function scanChanged(dir) {
  const { files } = changedFiles(dir);
  return files.flatMap((f) => scanFile(join(dir, f.path)).map((m) => `${f.path}: ${m}`));
}
