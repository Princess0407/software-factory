import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const file = (dir) => join(dir, '.factory', 'run.json');
export const readRun = (dir) => {
  try {
    return JSON.parse(readFileSync(file(dir), 'utf8'));
  } catch {
    return null;
  }
};
const write = (dir, r) => {
  mkdirSync(join(dir, '.factory'), { recursive: true });
  writeFileSync(file(dir), JSON.stringify(r, null, 1));
};

// A run is armed only by /factory:go, so ordinary sessions in a factory repo are never held back by the stop gate.
export const arm = (dir, { session = '', brief = false, tasks = 0 } = {}) =>
  write(dir, { armed: true, session, brief, tasksAtStart: tasks, continuations: 0, startedAt: Date.now() });
export const bump = (dir) => {
  const r = readRun(dir);
  write(dir, { ...r, continuations: r.continuations + 1 });
  return r.continuations + 1;
};
export const disarm = (dir, reason) => write(dir, { ...(readRun(dir) ?? {}), armed: false, reason });
