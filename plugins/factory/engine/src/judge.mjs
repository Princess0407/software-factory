import { appendFileSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export const LENSES = ['correctness', 'boundaries', 'ux'];
const file = (dir, id) => join(dir, '.factory', 'judgments', `${String(id).padStart(3, '0')}.jsonl`);

export function record(dir, id, lens, verdict, note) {
  if (!LENSES.includes(lens)) throw new Error(`lens must be one of ${LENSES.join(', ')}`);
  if (!['pass', 'fail'].includes(verdict)) throw new Error('verdict must be pass or fail');
  if (verdict === 'fail' && !note) throw new Error('a fail needs the one required fix');
  mkdirSync(join(dir, '.factory', 'judgments'), { recursive: true });
  appendFileSync(file(dir, id), `${JSON.stringify({ lens, verdict, note: note ?? '', ts: Date.now() })}\n`);
}

const latest = (dir, id) => {
  const by = {};
  try {
    for (const l of readFileSync(file(dir, id), 'utf8').split('\n').filter(Boolean)) {
      const j = JSON.parse(l);
      by[j.lens] = j;
    }
  } catch {
    // no judgments yet
  }
  return by;
};

// Risk decides who must look: low none, medium correctness, high correctness and boundaries (plus ux on UI).
export function required(risk, surface) {
  if (risk === 'low') return [];
  if (risk === 'medium') return ['correctness'];
  return surface !== 'none' ? ['correctness', 'boundaries', 'ux'] : ['correctness', 'boundaries'];
}

export function judgeProblems(dir, id, { risk, surface }) {
  const by = latest(dir, id);
  return required(risk, surface).flatMap((l) =>
    !by[l] ? [`judge lens "${l}" has not run`] : by[l].verdict === 'fail' ? [`judge "${l}" failed it: ${by[l].note}`] : [],
  );
}
