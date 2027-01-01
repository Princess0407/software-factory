#!/usr/bin/env node
import { appendFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { addAddon, listAddons } from '../src/addon.mjs';
import { scanChanged, scanFile } from '../src/attribution.mjs';
import { runChecks } from '../src/check.mjs';
import { findRoot, loadConfig } from '../src/config.mjs';
import { detect } from '../src/detect.mjs';
import { designApprove, designList, designNew, designPropose, designReject } from '../src/design.mjs';
import { runGuard } from '../src/guard.mjs';
import { init, installHooks } from '../src/init.mjs';
import { record } from '../src/judge.mjs';
import { buildReport, formatReport } from '../src/report.mjs';
import { arm, disarm, readRun } from '../src/run.mjs';
import { computeState, formatState } from '../src/state.mjs';
import { runStop } from '../src/stopgate.mjs';
import { acceptItem, failTask, lintTask, listTasks, newTask, setStatus } from '../src/task.mjs';

const HELP = `factory <command>
  status [--json]              where the repo stands and the one next action
  init                         write factory.json (run once per repo)
  detect                       suggest checks from the files in this repo
  hooks install                git commit-msg and pre-push guards (human override: FACTORY_ALLOW_PUSH=1)
  check [name...]              run configured checks, print failing output only
  report                       verdict from recorded evidence; exit 1 unless every check is a fresh PASS
  task new "<title>" [--risk low|medium|high] [--surface none|web|tui] [--design <name>] [--check <name>]...
  task list | lint <id> | set <id> <state> [--premise "<text>"] | fail <id> | accept <id> <n> "<evidence>"
  design new <name> --surface web|tui | propose <name> | approve <name> | reject <name> "<note>" | list
  judge record <id> <correctness|boundaries|ux> <pass|fail> ["<the one required fix>"]
  addon list | add <builtin-name|folder>
  run arm [--session <id>] [--brief] | disarm | show
  decision "<what and why>"    append to .factory/decisions.md
  attribution <file> | --changed
  guard | stop | session-context   hook entry points (read the event as JSON on stdin)`;

const bin = fileURLToPath(import.meta.url);
const [cmd, ...rest] = process.argv.slice(2);
const out = (s) => console.log(s);
const opts = (a, options) => parseArgs({ args: a, allowPositionals: true, options });
const home = () => findRoot(process.cwd()) ?? process.cwd();
const dir = home();

function task([sub, ...a]) {
  const cfg = loadConfig(dir);
  const { values: v, positionals: p } = opts(a, {
    risk: { type: 'string' },
    check: { type: 'string', multiple: true },
    premise: { type: 'string' },
    surface: { type: 'string' },
    design: { type: 'string' },
  });
  if (sub === 'new') out(newTask(cfg, dir, p.join(' '), { risk: v.risk, checks: v.check, surface: v.surface, design: v.design }));
  else if (sub === 'list') for (const t of listTasks(cfg, dir)) out(`${t.id}  ${t.status.padEnd(10)}${t.risk.padEnd(8)}${t.surface.padEnd(6)}${t.title}`);
  else if (sub === 'lint') {
    const problems = lintTask(cfg, dir, p[0]);
    out(problems.length ? problems.map((x) => `- ${x}`).join('\n') : 'card is ready');
    process.exitCode = problems.length ? 1 : 0;
  } else if (sub === 'set') setStatus(cfg, dir, p[0], p[1], { premise: v.premise, report: buildReport(cfg, dir) });
  else if (sub === 'accept') acceptItem(cfg, dir, p[0], p[1], p.slice(2).join(' '));
  else if (sub === 'fail') {
    const { retries, blocked } = failTask(cfg, dir, p[0]);
    out(blocked ? `attempt ${retries}: task blocked. Write down the shared premise before trying again.` : `attempt ${retries} recorded`);
  } else throw new Error('task new|list|lint|set|fail|accept');
}

function design([sub, ...a]) {
  const { values: v, positionals: p } = opts(a, { surface: { type: 'string' } });
  if (sub === 'new') designNew(dir, p[0], v.surface);
  else if (sub === 'propose') designPropose(dir, p[0]);
  else if (sub === 'approve') designApprove(dir, p[0]);
  else if (sub === 'reject') designReject(dir, p[0], p.slice(1).join(' '));
  else if (sub === 'list') for (const d of designList(dir)) out(`${d.name}  ${d.status}`);
  else throw new Error('design new|propose|approve|reject|list');
  if (sub !== 'list') out(`design ${p[0]}: ${sub} ok`);
}

async function sessionContext() {
  let raw = '';
  for await (const c of process.stdin) raw += c;
  let cwd = process.cwd();
  try {
    cwd = JSON.parse(raw).cwd || cwd;
  } catch {
    // no event payload
  }
  const root = findRoot(cwd);
  if (!root) return;
  out(`Software factory is active in this repo. Engine: node "${bin}" <command>. Run "status" to see the state and the one next action. Commands: /factory:go, /factory:status, /factory:design, /factory:judge, /factory:learn.`);
}

try {
  switch (cmd) {
    case 'status': {
      const s = computeState(loadConfig(dir), dir);
      out(rest.includes('--json') ? JSON.stringify({ phase: s.phase, terminal: s.terminal, action: s.action, task: s.task, checks: s.report.rows }) : formatState(s));
      break;
    }
    case 'init':
      init(dir);
      out('wrote factory.json and .factory/. Next: factory detect, then add the real checks.');
      break;
    case 'detect':
      out(JSON.stringify(detect(dir), null, 1));
      break;
    case 'hooks':
      if (rest[0] !== 'install') throw new Error('hooks install');
      for (const p of installHooks(dir)) out(`installed ${p}`);
      break;
    case 'check': {
      const results = runChecks(loadConfig(dir), dir, rest);
      for (const r of results) {
        out(`${r.name.padEnd(16)}${r.exit === 0 ? 'PASS' : 'FAIL'}  exit ${r.exit}  ${(r.ms / 1000).toFixed(1)}s`);
        if (r.exit !== 0) out(r.tail.replace(/^/gm, '    '));
      }
      process.exitCode = results.every((r) => r.exit === 0) ? 0 : 1;
      break;
    }
    case 'report': {
      const report = buildReport(loadConfig(dir), dir);
      out(formatReport(report));
      process.exitCode = report.ok ? 0 : 1;
      break;
    }
    case 'task':
      task(rest);
      break;
    case 'design':
      design(rest);
      break;
    case 'judge': {
      if (rest[0] !== 'record') throw new Error('judge record <id> <lens> <pass|fail> ["note"]');
      record(dir, rest[1], rest[2], rest[3], rest.slice(4).join(' '));
      out('recorded');
      break;
    }
    case 'addon':
      if (rest[0] === 'add') out(`added ${addAddon(dir, rest[1])}`);
      else for (const a of listAddons(dir)) out(`${a.name.padEnd(14)}${a.where.padEnd(10)}applies to ${a.applies_to.join(',')}  ${a.summary ?? ''}`);
      break;
    case 'run':
      if (rest[0] === 'arm') {
        const { values: v } = opts(rest.slice(1), { session: { type: 'string' }, brief: { type: 'boolean' } });
        arm(dir, { session: v.session, brief: v.brief, tasks: listTasks(loadConfig(dir), dir).length });
        out('armed');
      } else if (rest[0] === 'disarm') {
        disarm(dir, 'manual');
        out('disarmed');
      } else out(JSON.stringify(readRun(dir) ?? { armed: false }));
      break;
    case 'decision':
      mkdirSync(join(dir, '.factory'), { recursive: true });
      appendFileSync(join(dir, '.factory', 'decisions.md'), `- ${new Date().toISOString().slice(0, 10)} ${rest.join(' ')}\n`);
      out('logged');
      break;
    case 'attribution': {
      const hits = rest[0] === '--changed' ? scanChanged(dir) : scanFile(rest[0]);
      hits.forEach((h) => out(h));
      process.exitCode = hits.length ? 1 : 0;
      break;
    }
    case 'guard':
      process.exitCode = await runGuard();
      break;
    case 'stop':
      process.exitCode = await runStop();
      break;
    case 'session-context':
      await sessionContext();
      break;
    default:
      out(HELP);
      process.exitCode = cmd ? 1 : 0;
  }
} catch (e) {
  console.error(`factory: ${e.message}`);
  process.exitCode = 1;
}
