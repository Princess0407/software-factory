import { spawnSync } from 'node:child_process';
import { statSync } from 'node:fs';
import { join } from 'node:path';

// Files changed in the working tree (tracked or untracked), minus factory's own state.
export function changedFiles(dir) {
  const r = spawnSync('git', ['status', '--porcelain', '-z', '-uall'], { cwd: dir, encoding: 'utf8' });
  if (r.status !== 0) return { git: false, files: [] };
  const files = [];
  for (const entry of r.stdout.split('\0')) {
    if (entry.length < 4) continue;
    const path = entry.slice(3);
    if (path.startsWith('.factory/') || entry[0] === 'D' || entry[1] === 'D') continue;
    try {
      files.push({ path, mtime: statSync(join(dir, path)).mtimeMs });
    } catch {
      // rename entries list the old path as a bare second field; it no longer exists
    }
  }
  return { git: true, files };
}
