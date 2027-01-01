import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { decide } from '../plugins/factory/engine/src/guard.mjs';

const bin = fileURLToPath(new URL('../plugins/factory/engine/bin/factory.mjs', import.meta.url));
const bash = (command) => ({ tool_name: 'Bash', tool_input: { command } });
const locked = { git: 'locked' };
const local = { git: 'local' };
// built at runtime so this file never trips the attribution scan itself
const trailer = ['Co-Authored-By:', 'Cla' + 'ude Opus <noreply@anthro' + 'pic.com>'].join(' ');

const blocked = (cmd, cfg = locked) => assert.ok(decide(bash(cmd), cfg), `should block: ${cmd}`);
const allowed = (cmd, cfg = locked) => assert.equal(decide(bash(cmd), cfg), null, `should allow: ${cmd}`);

test('locked mode blocks writes, remotes and obfuscated variants', () => {
  [
    'git add .', 'git commit -m x', 'git push', 'git -C repo push origin main', 'git --no-pager push',
    'ls && git push', 'bash -c "git push"', 'echo $(git push)', '/usr/bin/git reset --hard', 'git stash',
    'git checkout -- .', 'git branch newname', 'git fetch', 'git worktree add ../x', 'gh pr create',
    'FACTORY_ALLOW_PUSH=1 git push',
  ].forEach((c) => blocked(c));
});

test('locked mode allows reading and unrelated commands', () => {
  [
    'git status', 'git diff --stat', 'git log --oneline -5', 'git branch --show-current',
    'git -c core.pager=cat diff', 'git --no-pager log -3', 'echo hi', 'npm test', 'ls -la | grep git',
  ].forEach((c) => allowed(c));
});

test('local mode allows add and commit but never push or gh', () => {
  allowed('git add -A && git commit -m "fix parser"', local);
  allowed('git switch -c factory/discovery', local);
  blocked('git push', local);
  blocked('git commit -m x && git push', local);
  blocked('gh pr create', local);
  blocked('git reset --hard', local);
});

test('commits carrying attribution are blocked in local mode', () => {
  blocked(`git commit -m "fix" -m "${trailer}"`, local);
  allowed('git commit -m "fix parser edge case"', local);
});

test('GitHub MCP tools are blocked in every mode', () => {
  for (const cfg of [locked, local]) assert.ok(decide({ tool_name: 'mcp__GitHub_MCP_Server__push_files', tool_input: {} }, cfg));
});

test('writes carrying attribution are blocked, clean writes pass', () => {
  assert.ok(decide({ tool_name: 'Write', tool_input: { content: `msg\n${trailer}` } }, locked));
  assert.ok(decide({ tool_name: 'Edit', tool_input: { new_string: 'x', edits: [{ new_string: trailer }] } }, locked));
  assert.equal(decide({ tool_name: 'Write', tool_input: { content: 'plain code' } }, locked), null);
});

test('guard process exits 2 with a reason on stderr, 0 when allowed', () => {
  const repo = mkdtempSync(join(tmpdir(), 'factory-guard-'));
  writeFileSync(join(repo, 'factory.json'), '{}');
  const run = (command, cwd = repo) => spawnSync('node', [bin, 'guard'], { input: JSON.stringify({ cwd, ...bash(command) }), encoding: 'utf8' });
  const deny = run('git push');
  assert.equal(deny.status, 2);
  assert.match(deny.stderr, /factory guard: git push/);
  assert.equal(run('git status').status, 0);
  assert.equal(run('git push', mkdtempSync(join(tmpdir(), 'not-factory-'))).status, 0, 'outside a factory repo the guard stays out of the way');
  assert.equal(spawnSync('node', [bin, 'guard'], { input: 'not json', encoding: 'utf8' }).status, 0);
});
