import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const MARKER = '# factory-managed';

export function init(dir) {
  const file = join(dir, 'factory.json');
  if (existsSync(file)) throw new Error('factory.json already exists');
  const cfg = { surfaces: [], git: 'locked', checks: [{ name: 'attribution', builtin: 'attribution' }] };
  writeFileSync(file, `${JSON.stringify(cfg, null, 2)}\n`);
  mkdirSync(join(dir, '.factory'), { recursive: true });
  writeFileSync(join(dir, '.factory', '.gitignore'), 'evidence/\nrun.json\n');
}

// Self-contained shell so the hooks keep working when the plugin updates and its install path changes.
export function installHooks(dir) {
  const r = spawnSync('git', ['rev-parse', '--git-path', 'hooks'], { cwd: dir, encoding: 'utf8' });
  if (r.status !== 0) throw new Error('not a git repo');
  const hooksDir = resolve(dir, r.stdout.trim());
  mkdirSync(hooksDir, { recursive: true });
  const scripts = {
    'commit-msg': `#!/bin/sh\n${MARKER}\nif grep -Eiq 'co-authored-by:.*(clau[d]e|anth[r]opic)|generated (with|by) (\\[?clau[d]e|clau[d]e code)|noreply@anth[r]opic\\.com' "$1"; then echo "commit message carries AI attribution" >&2; exit 1; fi\n`,
    'pre-push': `#!/bin/sh\n${MARKER}\n[ -n "$FACTORY_ALLOW_PUSH" ] || { echo "push blocked: run FACTORY_ALLOW_PUSH=1 git push yourself" >&2; exit 1; }\n`,
  };
  for (const [name, body] of Object.entries(scripts)) {
    const path = join(hooksDir, name);
    if (existsSync(path) && !readFileSync(path, 'utf8').includes(MARKER)) throw new Error(`${path} exists and is not factory-managed; not overwriting`);
    writeFileSync(path, body);
    chmodSync(path, 0o755);
  }
  return Object.keys(scripts).map((n) => join(hooksDir, n));
}
