import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { scanFile } from '../plugins/factory/engine/src/attribution.mjs';
import { runChecks } from '../plugins/factory/engine/src/check.mjs';
import { loadConfig } from '../plugins/factory/engine/src/config.mjs';
import { installHooks } from '../plugins/factory/engine/src/init.mjs';
import { buildReport } from '../plugins/factory/engine/src/report.mjs';
import { failTask, listTasks, newTask, setStatus } from '../plugins/factory/engine/src/task.mjs';

const bin = fileURLToPath(new URL('../plugins/factory/engine/bin/factory.mjs', import.meta.url));
const repo = () => {
  const dir = mkdtempSync(join(tmpdir(), 'factory-'));
  spawnSync('git', ['init', '-q'], { cwd: dir });
  return dir;
};
const readyCard = (cfg, dir, id) => {
  const f = join(dir, '.factory/tasks', readdirSync(join(dir, '.factory/tasks')).find((n) => parseInt(n, 10) === id));
  writeFileSync(f, readFileSync(f, 'utf8').replace('## Goal\n', '## Goal\nfix it\n').replace('- [ ] TODO :: check=', '- [ ] tests pass :: check=tests'));
};
const withChecks = (dir, checks) => ({ ...loadConfig(dir), checks });

test('check records exit codes and keeps only the tail of failing output', () => {
  const dir = repo();
  const cfg = withChecks(dir, [
    { name: 'ok', cmd: 'node -e "console.log(1)"' },
    { name: 'bad', cmd: `node -e "for(let i=0;i<100;i++)console.error('line'+i);process.exit(3)"`, tail: 5 },
  ]);
  const [ok, bad] = runChecks(cfg, dir);
  assert.equal(ok.exit, 0);
  assert.equal(bad.exit, 3);
  assert.equal(bad.tail.split('\n').length, 5);
  assert.match(bad.tail, /line99/);
  assert.ok(existsSync(join(dir, '.factory/evidence/latest.json')));
  assert.throws(() => runChecks(cfg, dir, ['nope']), /unknown check/);
});

test('report passes only on fresh evidence for every configured check', () => {
  const dir = repo();
  writeFileSync(join(dir, 'a.txt'), 'x');
  const cfg = withChecks(dir, [{ name: 'ok', cmd: 'true' }, { name: 'later', cmd: 'true' }]);
  assert.equal(buildReport(cfg, dir).rows[0].state, 'NOT RUN');
  runChecks(cfg, dir, ['ok']);
  assert.equal(buildReport(cfg, dir).ok, false, 'one check never ran');
  runChecks(cfg, dir);
  assert.equal(buildReport(cfg, dir).ok, true);
  const future = new Date(Date.now() + 5000);
  utimesSync(join(dir, 'a.txt'), future, future);
  const stale = buildReport(cfg, dir);
  assert.equal(stale.ok, false);
  assert.equal(stale.rows[0].state, 'STALE');
});

test('a failing check cannot be reported as passing', () => {
  const dir = repo();
  const cfg = withChecks(dir, [{ name: 'bad', cmd: 'false' }]);
  runChecks(cfg, dir);
  assert.equal(buildReport(cfg, dir).rows[0].state, 'FAIL');
});

test('two failed attempts block a task until the premise is written down', () => {
  const dir = repo();
  const cfg = { ...loadConfig(dir), checks: [{ name: 'tests', cmd: 'true' }] };
  newTask(cfg, dir, 'Fix discovery pagination', { risk: 'high' });
  newTask(cfg, dir, 'Second task');
  assert.deepEqual(listTasks(cfg, dir).map((t) => t.id), ['001', '002']);
  assert.equal(failTask(cfg, dir, 1).blocked, false);
  assert.equal(failTask(cfg, dir, 1).blocked, true);
  assert.equal(listTasks(cfg, dir)[0].status, 'blocked');
  assert.throws(() => setStatus(cfg, dir, 1, 'building'), /premise/);
  readyCard(cfg, dir, 1);
  setStatus(cfg, dir, 1, 'building', { premise: 'the API caps results at 10' });
  const t = listTasks(cfg, dir)[0];
  assert.equal(t.status, 'building');
  assert.match(readFileSync(join(dir, '.factory/tasks/001-fix-discovery-pagination.md'), 'utf8'), /## Premise review\nthe API caps/);
  assert.throws(() => setStatus(cfg, dir, 1, 'nonsense'), /state must be/);
});

test('attribution scan flags trailers and ignores clean files', () => {
  const dir = repo();
  const bad = join(dir, 'bad.txt');
  const good = join(dir, 'good.txt');
  writeFileSync(bad, `fix\n\n${['Co-Authored-By:', 'Cla' + 'ude <noreply@anthro' + 'pic.com>'].join(' ')}\n`);
  writeFileSync(good, 'just code\n');
  assert.ok(scanFile(bad).length > 0);
  assert.equal(scanFile(good).length, 0);
  const cli = spawnSync('node', [bin, 'attribution', bad], { encoding: 'utf8' });
  assert.equal(cli.status, 1);
});

test('installed git hooks reject attributed commits and unrequested pushes', () => {
  const dir = repo();
  installHooks(dir, bin);
  writeFileSync(join(dir, 'f.txt'), 'x');
  spawnSync('git', ['add', 'f.txt'], { cwd: dir });
  const env = { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' };
  const attributed = spawnSync('git', ['commit', '-q', '-m', `x\n\n${['Co-Authored-By:', 'Cla' + 'ude'].join(' ')}`], { cwd: dir, env, encoding: 'utf8' });
  assert.notEqual(attributed.status, 0);
  const clean = spawnSync('git', ['commit', '-q', '-m', 'x'], { cwd: dir, env, encoding: 'utf8' });
  assert.equal(clean.status, 0, clean.stderr);
  const hook = join(dir, '.git/hooks/pre-push');
  assert.notEqual(spawnSync('sh', [hook], { encoding: 'utf8' }).status, 0);
  assert.equal(spawnSync('sh', [hook], { env: { ...process.env, FACTORY_ALLOW_PUSH: '1' } }).status, 0);
});

test('hook installer refuses to overwrite a foreign hook', () => {
  const dir = repo();
  writeFileSync(join(dir, '.git/hooks/pre-push'), '#!/bin/sh\nexit 0\n');
  assert.throws(() => installHooks(dir, bin), /not factory-managed/);
});
