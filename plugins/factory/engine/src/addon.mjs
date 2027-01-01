import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const PLUGIN_ROOT = resolve(fileURLToPath(import.meta.url), '../../..');

function meta(file) {
  const m = readFileSync(file, 'utf8').match(/^---\r?\n([\s\S]*?)\r?\n---/);
  const o = {};
  for (const l of (m?.[1] ?? '').split(/\r?\n/)) {
    const i = l.indexOf(':');
    if (i > 0) o[l.slice(0, i).trim()] = l.slice(i + 1).trim();
  }
  return { ...o, applies_to: (o.applies_to ?? 'all').split(',').map((s) => s.trim()) };
}

const scan = (root, where) => {
  try {
    return readdirSync(root)
      .filter((n) => existsSync(join(root, n, 'ADDON.md')))
      .map((n) => ({ name: n, where, path: join(root, n), ...meta(join(root, n, 'ADDON.md')) }));
  } catch {
    return [];
  }
};

export const listAddons = (dir) => [...scan(join(dir, '.factory', 'addons'), 'installed'), ...scan(join(PLUGIN_ROOT, 'addons'), 'builtin')];

// Installed packs that apply to a task's surface. These are what the agent must read before designing or building UI.
export const addonsFor = (dir, surface) =>
  scan(join(dir, '.factory', 'addons'), 'installed').filter((a) => a.applies_to.includes('all') || a.applies_to.includes(surface));

export function addAddon(dir, ref) {
  const builtin = join(PLUGIN_ROOT, 'addons', ref);
  const src = existsSync(join(builtin, 'ADDON.md')) ? builtin : resolve(ref);
  if (!existsSync(join(src, 'ADDON.md'))) throw new Error(`${ref}: no ADDON.md (built-in packs: ${scan(join(PLUGIN_ROOT, 'addons'), 'builtin').map((a) => a.name).join(', ') || 'none'})`);
  const name = basename(src);
  mkdirSync(join(dir, '.factory', 'addons'), { recursive: true });
  cpSync(src, join(dir, '.factory', 'addons', name), { recursive: true });
  const file = join(dir, 'factory.json');
  const cfg = JSON.parse(readFileSync(file, 'utf8'));
  cfg.addons = [...new Set([...(cfg.addons ?? []), name])];
  writeFileSync(file, `${JSON.stringify(cfg, null, 2)}\n`);
  return name;
}
