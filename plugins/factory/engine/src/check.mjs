import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { scanChanged } from './attribution.mjs';
import { designVerify } from './design.mjs';

const evidencePath = (cfg, dir) => join(dir, cfg.evidenceDir, 'latest.json');

export function readEvidence(cfg, dir) {
  try {
    return JSON.parse(readFileSync(evidencePath(cfg, dir), 'utf8'));
  } catch {
    return {};
  }
}

// No retries by design: a check passes only if one run exits 0.
export function runChecks(cfg, dir, names = []) {
  const unknown = names.filter((n) => !cfg.checks.some((c) => c.name === n));
  if (unknown.length) throw new Error(`unknown check: ${unknown.join(', ')}`);
  const picked = cfg.checks.filter((c) => !names.length || names.includes(c.name));
  if (!picked.length) throw new Error('no checks configured in factory.json');

  const results = picked.map((c) => {
    const t0 = Date.now();
    if (c.builtin) {
      const hits = c.builtin === 'attribution' ? scanChanged(dir) : c.builtin === 'design-lock' ? designVerify(dir) : null;
      if (!hits) throw new Error(`unknown builtin check: ${c.builtin}`);
      return { name: c.name, cmd: `builtin:${c.builtin}`, exit: hits.length ? 1 : 0, ms: Date.now() - t0, ts: Date.now(), tail: hits.join('\n') };
    }
    const r = spawnSync(c.cmd, { shell: true, cwd: dir, encoding: 'utf8', timeout: (c.timeout ?? 300) * 1000, maxBuffer: 64 * 1024 * 1024 });
    const lines = `${r.stdout ?? ''}${r.stderr ?? ''}`.trimEnd().split('\n');
    return {
      name: c.name,
      cmd: c.cmd,
      exit: r.status ?? (r.signal ? 124 : 1),
      ms: Date.now() - t0,
      ts: Date.now(),
      tail: lines.slice(-(c.tail ?? 30)).join('\n'),
    };
  });

  const evidence = readEvidence(cfg, dir);
  for (const r of results) evidence[r.name] = r;
  mkdirSync(join(dir, cfg.evidenceDir), { recursive: true });
  writeFileSync(evidencePath(cfg, dir), JSON.stringify(evidence, null, 1));
  return results;
}
