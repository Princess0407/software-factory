import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

const DEFAULTS = {
  surfaces: [],
  git: 'locked',
  checks: [],
  addons: [],
  stopCap: 3,
  tasksDir: '.factory/tasks',
  evidenceDir: '.factory/evidence',
};

// The plugin is installed once and its hooks fire in every repo, so everything keys off the nearest factory.json.
export function findRoot(start) {
  let d = resolve(start);
  for (;;) {
    if (existsSync(join(d, 'factory.json'))) return d;
    const parent = dirname(d);
    if (parent === d) return null;
    d = parent;
  }
}

export function loadConfig(dir) {
  const file = join(dir, 'factory.json');
  const user = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {};
  const cfg = { ...DEFAULTS, ...user };
  if (!['locked', 'local'].includes(cfg.git)) {
    throw new Error(`factory.json: git must be "locked" or "local", got ${JSON.stringify(cfg.git)}`);
  }
  if (!Number.isInteger(cfg.stopCap) || cfg.stopCap < 0) throw new Error('factory.json: stopCap must be a non-negative integer');
  return cfg;
}
