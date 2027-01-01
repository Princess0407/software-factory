import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const src = (f) => `../plugins/factory/engine/src/${f}.mjs`;
const { loadConfig } = await import(src('config'));
const { runChecks } = await import(src('check'));
const { acceptItem, newTask, setStatus, lintTask, listTasks } = await import(src('task'));
const { designApprove, designNew, designPropose, designReject } = await import(src('design'));
const { record } = await import(src('judge'));
const { computeState } = await import(src('state'));
const { arm, readRun } = await import(src('run'));
const { decideStop } = await import(src('stopgate'));
const { decide } = await import(src('guard'));
const { addAddon, addonsFor } = await import(src('addon'));
const { detect } = await import(src('detect'));
const { installHooks } = await import(src('init'));

const bin = fileURLToPath(new URL('../plugins/factory/engine/bin/factory.mjs', import.meta.url));
const repo = (checks = [{ name: 'tests', cmd: 'true' }], extra = {}) => {
  const dir = mkdtempSync(join(tmpdir(), 'factory-'));
  spawnSync('git', ['init', '-q'], { cwd: dir });
  writeFileSync(join(dir, 'factory.json'), JSON.stringify({ checks, ...extra }));
  return { dir, cfg: loadConfig(dir) };
};
const fill = (dir, id, edits) => {
  const f = join(dir, '.factory/tasks', readdirSync(join(dir, '.factory/tasks')).find((n) => parseInt(n, 10) === id));
  let t = readFileSync(f, 'utf8');
  for (const [a, b] of edits) t = t.replace(a, b);
  writeFileSync(f, t);
};
const ready = (dir, id, accept = '- [ ] tests pass :: check=tests') => fill(dir, id, [['## Goal\n', '## Goal\nship it\n'], ['- [ ] TODO :: check=', accept]]);

test('a stub card cannot be planned; a card with provable acceptance can', () => {
  const { dir, cfg } = repo();
  newTask(cfg, dir, 'Improve discovery');
  assert.throws(() => setStatus(cfg, dir, 1, 'planned'), /Goal is empty[\s\S]*TODO/);
  ready(dir, 1);
  assert.deepEqual(lintTask(cfg, dir, 1), []);
  fill(dir, 1, [['check=tests', 'check=nope']]);
  assert.match(lintTask(cfg, dir, 1).join(), /no check named "nope"/);
});

test('review needs passing checks, recorded evidence and the judges the risk requires', () => {
  const { dir, cfg } = repo();
  newTask(cfg, dir, 'Risky change', { risk: 'high' });
  ready(dir, 1, '- [ ] tests pass :: check=tests\n- [ ] output looks right :: evidence=log');
  setStatus(cfg, dir, 1, 'building');
  const report = () => ({ rows: runChecks(cfg, dir).map((r) => ({ name: r.name, state: r.exit === 0 ? 'PASS' : 'FAIL' })) });
  assert.throws(() => setStatus(cfg, dir, 1, 'review', { report: report() }), /needs log evidence/);
  acceptItem(cfg, dir, 1, 2, 'see .factory/evidence/out.txt');
  assert.throws(() => setStatus(cfg, dir, 1, 'review', { report: report() }), /judge lens "correctness" has not run/);
  record(dir, 1, 'correctness', 'pass');
  record(dir, 1, 'boundaries', 'fail', 'db call leaks into the UI layer');
  assert.throws(() => setStatus(cfg, dir, 1, 'review', { report: report() }), /boundaries" failed it: db call leaks/);
  record(dir, 1, 'boundaries', 'pass');
  setStatus(cfg, dir, 1, 'review', { report: report() });
  assert.equal(listTasks(cfg, dir)[0].status, 'review');
  assert.throws(() => record(dir, 1, 'boundaries', 'fail'), /required fix/);
});

test('a design must be proposed, approved and frozen before UI work starts, and cannot drift after', () => {
  const { dir, cfg } = repo([{ name: 'design-lock', builtin: 'design-lock' }]);
  newTask(cfg, dir, 'Landing page', { surface: 'web', design: 'landing' });
  ready(dir, 1, '- [ ] design intact :: check=design-lock');
  setStatus(cfg, dir, 1, 'planned');
  assert.throws(() => setStatus(cfg, dir, 1, 'building'), /design "landing" is missing/);
  designNew(dir, 'landing', 'web');
  assert.throws(() => designPropose(dir, 'landing'), /still the skeleton/);
  writeFileSync(join(dir, '.factory/design/landing/wireframe.html'), '<!doctype html><h1>Hero</h1>');
  designPropose(dir, 'landing');
  assert.equal(computeState(cfg, dir).phase, 'await-design');
  assert.equal(computeState(cfg, dir).terminal, true, 'waiting for the human is not the agent stopping early');
  assert.throws(() => setStatus(cfg, dir, 1, 'building'), /proposed; it must be frozen/);
  designApprove(dir, 'landing');
  setStatus(cfg, dir, 1, 'building');
  assert.equal(runChecks(cfg, dir)[0].exit, 0);
  writeFileSync(join(dir, '.factory/design/landing/wireframe.html'), '<h1>changed</h1>');
  const drift = runChecks(cfg, dir)[0];
  assert.equal(drift.exit, 1);
  assert.match(drift.tail, /landing\/wireframe.html changed after freeze/);
  designReject(dir, 'landing', 'hero too tall');
  assert.match(readFileSync(join(dir, '.factory/design/landing/brief.md'), 'utf8'), /hero too tall/);
});

test('state machine names one next action per phase', () => {
  const { dir, cfg } = repo([{ name: 'tests', cmd: 'false' }]);
  assert.equal(computeState(cfg, dir).phase, 'idle');
  newTask(cfg, dir, 'Fix it');
  assert.equal(computeState(cfg, dir).phase, 'plan');
  ready(dir, 1);
  setStatus(cfg, dir, 1, 'planned');
  assert.equal(computeState(cfg, dir).phase, 'build');
  setStatus(cfg, dir, 1, 'building');
  runChecks(cfg, dir);
  assert.equal(computeState(cfg, dir).phase, 'verify');
  writeFileSync(join(dir, 'factory.json'), JSON.stringify({ checks: [{ name: 'tests', cmd: 'true' }] }));
  const cfg2 = loadConfig(dir);
  runChecks(cfg2, dir);
  assert.equal(computeState(cfg2, dir).phase, 'judge', 'medium risk needs the correctness judge');
  record(dir, 1, 'correctness', 'pass');
  assert.equal(computeState(cfg2, dir).phase, 'finish');
});

test('stop gate holds the agent until the task is in review, then lets go; cap ends a stuck run', () => {
  const { dir, cfg } = repo([{ name: 'tests', cmd: 'false' }], { stopCap: 3 });
  newTask(cfg, dir, 'Fix it', { risk: 'low' });
  ready(dir, 1);
  setStatus(cfg, dir, 1, 'building');
  assert.equal(decideStop({ session_id: 's' }, cfg, dir), null, 'not armed: ordinary sessions are never held');
  arm(dir, { session: 's', tasks: 1 });
  assert.equal(decideStop({ session_id: 'other' }, cfg, dir), null, 'another session is not held');
  for (let i = 1; i <= 3; i++) assert.match(decideStop({ session_id: 's' }, cfg, dir), new RegExp(`\\(${i}/3\\)`));
  assert.equal(decideStop({ session_id: 's' }, cfg, dir), null, 'cap reached');
  assert.equal(readRun(dir).armed, false);
  assert.match(readFileSync(join(dir, '.factory/tasks', readdirSync(join(dir, '.factory/tasks'))[0]), 'utf8'), /Stopped by factory/);
  arm(dir, { session: 's', tasks: 1 });
  runChecks({ ...cfg, checks: [{ name: 'tests', cmd: 'true' }] }, dir);
  const passing = { ...cfg, checks: [{ name: 'tests', cmd: 'true' }] };
  setStatus(passing, dir, 1, 'review', { report: { rows: [{ name: 'tests', state: 'PASS' }] } });
  assert.equal(decideStop({ session_id: 's' }, passing, dir), null);
  assert.equal(readRun(dir).armed, false, 'terminal state disarms');
});

test('a brief with no cards yet is not allowed to end the run', () => {
  const { dir, cfg } = repo();
  arm(dir, { session: 's', brief: true, tasks: 0 });
  assert.match(decideStop({ session_id: 's' }, cfg, dir), /no task cards yet/);
});

test('stop hook prints a block decision as JSON and never traps on bad input', () => {
  const { dir, cfg } = repo([{ name: 'tests', cmd: 'false' }]);
  newTask(cfg, dir, 'Fix it');
  ready(dir, 1);
  setStatus(cfg, dir, 1, 'building');
  arm(dir, { session: 's', tasks: 1 });
  const r = spawnSync('node', [bin, 'stop'], { input: JSON.stringify({ cwd: dir, session_id: 's' }), encoding: 'utf8' });
  assert.equal(r.status, 0);
  assert.equal(JSON.parse(r.stdout).decision, 'block');
  assert.equal(spawnSync('node', [bin, 'stop'], { input: '{{', encoding: 'utf8' }).stdout, '');
});

test('guard protects settings, the plugin and the git mode', () => {
  const cfg = { git: 'locked' };
  const bash = (command) => ({ tool_name: 'Bash', tool_input: { command } });
  assert.match(decide({ tool_name: 'Write', tool_input: { file_path: '/r/.claude/settings.local.json', content: '{}' } }, cfg), /settings/);
  assert.match(decide(bash('echo {} > .claude/settings.local.json'), cfg), /settings/);
  assert.equal(decide(bash('cat .claude/settings.local.json'), cfg), null);
  assert.match(decide(bash('claude plugin disable factory'), cfg), /plugin/);
  assert.match(decide({ tool_name: 'Edit', tool_input: { file_path: '/r/factory.json', new_string: '"git": "local"' } }, cfg), /git mode/);
  assert.equal(decide({ tool_name: 'Edit', tool_input: { file_path: '/r/factory.json', new_string: '"cmd": "pytest -q"' } }, cfg), null);
});

test('add-on packs install into the repo and are found by surface', () => {
  const { dir } = repo();
  assert.equal(addAddon(dir, 'cli-kit'), 'cli-kit');
  assert.deepEqual(JSON.parse(readFileSync(join(dir, 'factory.json'), 'utf8')).addons, ['cli-kit']);
  assert.equal(addonsFor(dir, 'tui').length, 1);
  assert.equal(addonsFor(dir, 'web').length, 0);
  assert.throws(() => addAddon(dir, 'nope'), /no ADDON.md/);
});

test('detect suggests checks from the files present', () => {
  const dir = mkdtempSync(join(tmpdir(), 'factory-detect-'));
  writeFileSync(join(dir, 'package.json'), JSON.stringify({ scripts: { test: 'x', lint: 'y' } }));
  mkdirSync(join(dir, 'tests'));
  const names = detect(dir).suggestions.map((s) => s.cmd);
  assert.ok(names.includes('npm run test') && names.includes('npm run lint') && names.includes('pytest -q'));
});

test('the commit-msg git hook rejects AI attribution without needing node', () => {
  const { dir } = repo();
  installHooks(dir);
  const trailer = ['Co-Authored-By:', 'Cla' + 'ude', '<noreply@anthro' + 'pic.com>'].join(' ');
  writeFileSync(join(dir, 'a.txt'), 'x');
  const git = (...a) => spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { cwd: dir, encoding: 'utf8' });
  git('add', 'a.txt');
  assert.notEqual(git('commit', '-m', `feat\n\n${trailer}`).status, 0);
  assert.equal(git('commit', '-m', 'feat: plain').status, 0);
});
