import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const SKELETON = 'factory:skeleton';
const base = (dir, name) => join(dir, '.factory', 'design', name);
const wire = (surface) => (surface === 'tui' ? 'wireframe.txt' : 'wireframe.html');
const sha = (file) => createHash('sha256').update(readFileSync(file)).digest('hex');
const readState = (dir, name) => {
  try {
    return JSON.parse(readFileSync(join(base(dir, name), 'state.json'), 'utf8'));
  } catch {
    return null;
  }
};
const writeState = (dir, name, s) => writeFileSync(join(base(dir, name), 'state.json'), JSON.stringify(s, null, 1));
const files = (s) => [wire(s.surface), 'tokens.css', 'brief.md'];

export const designState = (dir, name) => (name ? readState(dir, name)?.status ?? null : null);

export function designNew(dir, name, surface) {
  if (!/^[a-z0-9-]+$/.test(name ?? '')) throw new Error('design name: lowercase letters, digits, dashes');
  if (!['web', 'tui'].includes(surface)) throw new Error('surface must be web or tui');
  const d = base(dir, name);
  if (existsSync(d)) throw new Error(`design ${name} already exists`);
  mkdirSync(d, { recursive: true });
  writeFileSync(join(d, 'brief.md'), `# ${name}\n\n## Screens\n\n## Reference (screenshots, add-on packs, links)\n\n## Must never\n`);
  writeFileSync(join(d, 'tokens.css'), `/* ${SKELETON} */\n:root {\n  --bg: #0e0f11;\n  --fg: #e8e8ea;\n  --muted: #8b8d93;\n  --accent: #7c9cff;\n  --radius: 8px;\n  --space: 8px;\n  --font: system-ui, sans-serif;\n}\n`);
  writeFileSync(
    join(d, wire(surface)),
    surface === 'tui'
      ? `${SKELETON}\nDraw each screen as a text grid at the target size (e.g. 100x30). One block per screen.\n`
      : `<!doctype html><!-- ${SKELETON} -->\n<meta charset="utf-8"><link rel="stylesheet" href="tokens.css">\n<title>${name}</title>\n`,
  );
  writeState(dir, name, { status: 'draft', surface });
}

// The one human-visible pause: the agent proposes, the human approves, then the hashes lock.
export function designPropose(dir, name) {
  const s = readState(dir, name);
  if (!s) throw new Error(`no design ${name}`);
  const w = join(base(dir, name), wire(s.surface));
  if (readFileSync(w, 'utf8').includes(SKELETON)) throw new Error('wireframe is still the skeleton');
  writeState(dir, name, { ...s, status: 'proposed', hashes: Object.fromEntries(files(s).map((f) => [f, sha(join(base(dir, name), f))])) });
}

export function designApprove(dir, name) {
  const s = readState(dir, name);
  if (s?.status !== 'proposed') throw new Error(`design ${name} is ${s?.status ?? 'missing'}, not proposed`);
  const moved = designProblems(dir, name);
  if (moved.length) throw new Error(`design changed after it was proposed: ${moved.join(', ')}; propose again`);
  writeState(dir, name, { ...s, status: 'frozen', approvedAt: new Date().toISOString() });
}

export function designReject(dir, name, note) {
  const s = readState(dir, name);
  if (!s) throw new Error(`no design ${name}`);
  writeFileSync(join(base(dir, name), 'brief.md'), `${readFileSync(join(base(dir, name), 'brief.md'), 'utf8')}\n## Rejected\n${note}\n`);
  writeState(dir, name, { status: 'draft', surface: s.surface });
}

// Files whose bytes no longer match the proposed or frozen hashes.
export function designProblems(dir, name) {
  const s = readState(dir, name);
  if (!s?.hashes) return [];
  return files(s).filter((f) => !existsSync(join(base(dir, name), f)) || sha(join(base(dir, name), f)) !== s.hashes[f]);
}

export function designList(dir) {
  try {
    return readdirSync(join(dir, '.factory', 'design')).map((name) => ({ name, status: designState(dir, name) }));
  } catch {
    return [];
  }
}

// Builtin check: a frozen design may not drift.
export function designVerify(dir) {
  return designList(dir)
    .filter((d) => d.status === 'frozen')
    .flatMap((d) => designProblems(dir, d.name).map((f) => `${d.name}/${f} changed after freeze`));
}
