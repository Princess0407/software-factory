import { designState } from './design.mjs';
import { buildReport } from './report.mjs';
import { acceptanceProblems, currentTask, lintTask, listTasks } from './task.mjs';
import { judgeProblems } from './judge.mjs';
import { readTask } from './task.mjs';

// One deterministic answer to "what happens next", so the agent never has to guess the workflow.
export function computeState(cfg, dir) {
  const report = buildReport(cfg, dir);
  const tasks = listTasks(cfg, dir);
  const t = currentTask(cfg, dir);
  const done = (phase, action, terminal = false, task = t) => ({ phase, action, terminal, task, report, tasks });
  if (!t) {
    const blocked = tasks.find((x) => x.status === 'blocked');
    if (blocked) return done('blocked', `task ${blocked.id} is blocked. Tell the human the premise both attempts shared, then: factory task set ${blocked.id} planned --premise "<text>"`, true, blocked);
    const review = tasks.filter((x) => x.status === 'review');
    if (review.length) return done('human-review', `task ${review.map((x) => x.id).join(', ')} wait for the human to review and commit`, true);
    return done('idle', !report.ok && cfg.checks.length ? 'no open task but checks are not passing: write a card to fix them' : 'no open task: create cards from the human brief (factory task new ...)', true);
  }
  const id = t.id;
  if (t.status === 'inbox') return done('plan', `task ${id} is a stub. Fill Goal, Acceptance (each line ":: check=<name>" or ":: evidence=<kind>") and Oracle, then: factory task set ${id} planned`);
  if (t.status === 'planned') {
    const problems = lintTask(cfg, dir, id);
    if (problems.length) return done('plan', `task ${id} card problems: ${problems.join('; ')}`);
    if (t.surface !== 'none') {
      const s = designState(dir, t.design);
      if (s === null) return done('design', `factory design new ${t.design} --surface ${t.surface}, then read the add-on packs (factory addon list) and the brief`);
      if (s === 'draft') return done('design', `draw the wireframe in .factory/design/${t.design}/ against tokens.css and any add-on pack, run the design judge, then: factory design propose ${t.design}`);
      if (s === 'proposed') return done('await-design', `design "${t.design}" is proposed. The human approves with: factory design approve ${t.design}`, true);
    }
    return done('build', `factory task set ${id} building, then build to the Acceptance and Oracle`);
  }
  if (!cfg.checks.length) return done('setup', 'no checks in factory.json: add the repo checks first');
  if (!report.ok) {
    const bad = report.rows.filter((r) => r.state !== 'PASS').map((r) => `${r.name} ${r.state}`).join(', ');
    return done('verify', `task ${id}: ${bad}. Run factory check, fix the cause, repeat. Two failed attempts at the same cause: factory task fail ${id} and stop`);
  }
  const acc = acceptanceProblems(cfg, dir, id, report);
  if (acc.length) return done('evidence', `task ${id}: ${acc.join('; ')}`);
  const text = readTask(cfg, dir, id);
  const judge = judgeProblems(dir, id, { risk: t.risk, surface: t.surface });
  if (judge.length) return done('judge', `task ${id}: ${judge.join('; ')}. Run /factory:judge ${id}`);
  return done('finish', `factory task set ${id} review`, false, { ...t, text });
}

export function formatState(s) {
  const lines = [];
  if (s.task) lines.push(`task ${s.task.id} ${s.task.status} (risk ${s.task.risk}, surface ${s.task.surface}): ${s.task.title}`);
  lines.push(s.report.rows.length ? `checks: ${s.report.rows.map((r) => `${r.name} ${r.state}`).join(', ')}` : 'checks: none configured');
  lines.push(`phase: ${s.phase}${s.terminal ? ' (waiting, nothing for the agent to do)' : ''}`);
  lines.push(`next: ${s.action}`);
  return lines.join('\n');
}
