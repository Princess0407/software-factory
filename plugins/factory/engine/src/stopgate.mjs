import { findRoot, loadConfig } from './config.mjs';
import { bump, disarm, readRun } from './run.mjs';
import { computeState } from './state.mjs';
import { appendNote, listTasks } from './task.mjs';

// Returns the reason to keep working, or null to let the agent stop. Bounded by stopCap so it cannot burn tokens forever.
export function decideStop(input, cfg, dir) {
  const run = readRun(dir);
  if (!run?.armed) return null;
  if (run.session && input.session_id && run.session !== input.session_id) return null;
  let s = computeState(cfg, dir);
  if (s.phase === 'idle' && run.brief && listTasks(cfg, dir).length <= run.tasksAtStart) {
    s = { ...s, terminal: false, action: 'the brief has no task cards yet: plan them (factory task new ...), then build' };
  }
  if (s.terminal) {
    disarm(dir, s.phase);
    return null;
  }
  if (run.continuations >= cfg.stopCap) {
    disarm(dir, 'stop cap reached');
    if (s.task) appendNote(cfg, dir, s.task.id, `\n## Stopped by factory\nStop cap of ${cfg.stopCap} reached at phase "${s.phase}". Next was: ${s.action}`);
    return null;
  }
  const n = bump(dir);
  return `factory (${n}/${cfg.stopCap}): not finished. ${s.action}. Do not stop until the task is in review or blocked.`;
}

export async function runStop() {
  let raw = '';
  for await (const chunk of process.stdin) raw += chunk;
  try {
    const input = JSON.parse(raw);
    const root = findRoot(input.cwd || process.cwd());
    if (!root) return 0;
    const reason = decideStop(input, loadConfig(root), root);
    if (reason) process.stdout.write(`${JSON.stringify({ decision: 'block', reason })}\n`);
  } catch {
    // a broken gate must never trap the session
  }
  return 0;
}
