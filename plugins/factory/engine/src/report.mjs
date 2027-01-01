import { readEvidence } from './check.mjs';
import { changedFiles } from './git.mjs';

// Verdict comes from recorded evidence, never from the agent. A pass older than the newest edit is STALE.
export function buildReport(cfg, dir) {
  const evidence = readEvidence(cfg, dir);
  const { git, files } = changedFiles(dir);
  const newest = Math.max(0, ...files.map((f) => f.mtime));
  const rows = cfg.checks.map((c) => {
    const r = evidence[c.name];
    const state = !r ? 'NOT RUN' : r.exit !== 0 ? 'FAIL' : r.ts < newest ? 'STALE' : 'PASS';
    return { name: c.name, state, exit: r?.exit ?? null, ms: r?.ms ?? null };
  });
  return { rows, git, changed: files.length, ok: rows.length > 0 && rows.every((r) => r.state === 'PASS') };
}

export function formatReport({ rows, git, changed, ok }) {
  const lines = rows.map((r) => `${r.name.padEnd(16)}${r.state.padEnd(9)}exit ${String(r.exit ?? '-').padEnd(4)}${r.ms == null ? '' : `${(r.ms / 1000).toFixed(1)}s`}`);
  if (!rows.length) lines.push('no checks configured');
  lines.push(`verdict: ${ok ? 'PASS' : 'NOT PASSING'}`);
  lines.push(git ? `changed files: ${changed}` : 'not a git repo: staleness not checked');
  return lines.join('\n');
}
