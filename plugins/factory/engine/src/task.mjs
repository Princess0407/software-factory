import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { designState } from './design.mjs';
import { judgeProblems } from './judge.mjs';

export const STATES = ['inbox', 'planned', 'building', 'verifying', 'review', 'done', 'blocked'];
export const ACTIVE = ['building', 'verifying', 'planned', 'inbox'];
const RETRY_LIMIT = 2;
const ITEM = /^- \[( |x)\] (.+?) :: (check|evidence)=(\S*)(?: -- (.*))?$/;

const root = (cfg, dir) => join(dir, cfg.tasksDir);
const names = (cfg, dir) => {
  try {
    return readdirSync(root(cfg, dir)).filter((f) => /^\d+-.*\.md$/.test(f)).sort();
  } catch {
    return [];
  }
};
const pathOf = (cfg, dir, id) => {
  const f = names(cfg, dir).find((n) => parseInt(n, 10) === Number(id));
  if (!f) throw new Error(`no task ${id}`);
  return join(root(cfg, dir), f);
};
const field = (text, key) => text.match(new RegExp(`^${key}: (.*)$`, 'm'))?.[1];
const setField = (text, key, value) => text.replace(new RegExp(`^${key}: .*$`, 'm'), `${key}: ${value}`);
const section = (text, title) => (text.split(new RegExp(`^## ${title}.*$`, 'm'))[1] ?? '').split(/^## /m)[0];

export const readTask = (cfg, dir, id) => readFileSync(pathOf(cfg, dir, id), 'utf8');

export function newTask(cfg, dir, title, { risk = 'medium', checks = [], surface = 'none', design = '' } = {}) {
  if (!['low', 'medium', 'high'].includes(risk)) throw new Error('risk must be low, medium or high');
  if (!['none', 'web', 'tui'].includes(surface)) throw new Error('surface must be none, web or tui');
  if (!title) throw new Error('task needs a title');
  mkdirSync(root(cfg, dir), { recursive: true });
  const next = Math.max(0, ...names(cfg, dir).map((n) => parseInt(n, 10))) + 1;
  const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
  const name = `${String(next).padStart(3, '0')}-${slug}.md`;
  const accept = checks.length ? checks.map((c) => `- [ ] ${c} passes :: check=${c}`).join('\n') : '- [ ] TODO :: check=';
  writeFileSync(
    join(root(cfg, dir), name),
    `---\nstatus: inbox\nrisk: ${risk}\nretries: 0\nsurface: ${surface}\ndesign: ${design}\n---\n# ${title}\n\n## Goal\n\n## Acceptance\n${accept}\n\n## Oracle (frozen before building)\n\n## Out of scope\n\n## Notes\n`,
  );
  return name;
}

export function listTasks(cfg, dir) {
  return names(cfg, dir).map((n) => {
    const text = readFileSync(join(root(cfg, dir), n), 'utf8');
    return {
      id: String(parseInt(n, 10)).padStart(3, '0'),
      status: field(text, 'status'),
      risk: field(text, 'risk'),
      surface: field(text, 'surface') || 'none',
      design: field(text, 'design') || '',
      title: text.match(/^# (.*)$/m)?.[1] ?? n,
    };
  });
}

export function currentTask(cfg, dir) {
  const all = listTasks(cfg, dir);
  for (const s of ACTIVE) {
    const t = all.find((x) => x.status === s);
    if (t) return t;
  }
  return null;
}

export function parseAcceptance(text) {
  return section(text, 'Acceptance')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.startsWith('- ['))
    .map((line, i) => {
      const m = line.match(ITEM);
      return m ? { n: i + 1, line, done: m[1] === 'x', text: m[2], kind: m[3], ref: m[4], note: m[5] ?? '' } : { n: i + 1, line, bad: true };
    });
}

// A card is only buildable when "done" is defined by things a script can see.
export function lintTask(cfg, dir, id) {
  const text = readTask(cfg, dir, id);
  const problems = [];
  if (!section(text, 'Goal').trim()) problems.push('Goal is empty');
  const items = parseAcceptance(text);
  if (!items.length) problems.push('Acceptance has no items');
  for (const it of items) {
    if (it.bad) problems.push(`acceptance item ${it.n} is malformed (use "- [ ] text :: check=<name>" or ":: evidence=<kind>")`);
    else if (it.text === 'TODO') problems.push(`acceptance item ${it.n} is still TODO`);
    else if (it.kind === 'check' && !cfg.checks.some((c) => c.name === it.ref)) problems.push(`acceptance item ${it.n}: no check named "${it.ref}" in factory.json`);
    else if (it.kind === 'evidence' && !it.ref) problems.push(`acceptance item ${it.n}: evidence needs a kind, e.g. evidence=screenshot`);
  }
  if ((field(text, 'surface') || 'none') !== 'none' && !field(text, 'design')) problems.push('UI task needs a design: name in the header');
  return problems;
}

// Everything the report and the card can prove, measured against what the card promised.
export function acceptanceProblems(cfg, dir, id, report) {
  const problems = [];
  for (const it of parseAcceptance(readTask(cfg, dir, id))) {
    if (it.bad) continue;
    if (it.kind === 'check') {
      const row = report.rows.find((r) => r.name === it.ref);
      if (!row || row.state !== 'PASS') problems.push(`${it.text}: check ${it.ref} is ${row?.state ?? 'missing'}`);
    } else if (!it.done || !it.note) problems.push(`${it.text}: needs ${it.ref} evidence (factory task accept ${id} ${it.n} "<path or note>")`);
  }
  return problems;
}

export function acceptItem(cfg, dir, id, n, note) {
  if (!note) throw new Error('evidence note is required');
  const file = pathOf(cfg, dir, id);
  const text = readFileSync(file, 'utf8');
  const it = parseAcceptance(text).find((x) => x.n === Number(n));
  if (!it || it.bad) throw new Error(`no acceptance item ${n}`);
  if (it.kind !== 'evidence') throw new Error(`item ${n} is a check; it passes by running it`);
  writeFileSync(file, text.replace(it.line, `- [x] ${it.text} :: evidence=${it.ref} -- ${note}`));
}

// Gates live here so no prompt has to remember them.
export function setStatus(cfg, dir, id, state, { premise, report } = {}) {
  if (!STATES.includes(state)) throw new Error(`state must be one of ${STATES.join(', ')}`);
  const file = pathOf(cfg, dir, id);
  let text = readFileSync(file, 'utf8');
  if (field(text, 'status') === 'blocked' && state !== 'blocked') {
    if (!premise) throw new Error('task is blocked: pass --premise "<the assumption both failed attempts shared>"');
    text = setField(text, 'retries', 0) + `\n## Premise review\n${premise}\n`;
  }
  if (state === 'planned' || state === 'building') {
    const problems = lintTask(cfg, dir, id);
    if (problems.length) throw new Error(`task ${id} is not ready:\n- ${problems.join('\n- ')}`);
  }
  if (state === 'building' && (field(text, 'surface') || 'none') !== 'none') {
    const name = field(text, 'design');
    if (designState(dir, name) !== 'frozen') throw new Error(`design "${name}" is ${designState(dir, name) ?? 'missing'}; it must be frozen before building`);
  }
  if (state === 'review' || state === 'done') {
    if (!report) throw new Error('internal: report required to leave building');
    const problems = [
      ...acceptanceProblems(cfg, dir, id, report),
      ...judgeProblems(dir, id, { risk: field(text, 'risk'), surface: field(text, 'surface') || 'none' }),
    ];
    if (problems.length) throw new Error(`task ${id} is not done:\n- ${problems.join('\n- ')}`);
  }
  writeFileSync(file, setField(text, 'status', state));
}

export function failTask(cfg, dir, id) {
  const file = pathOf(cfg, dir, id);
  let text = readFileSync(file, 'utf8');
  const retries = Number(field(text, 'retries')) + 1;
  const blocked = retries >= RETRY_LIMIT;
  text = setField(setField(text, 'retries', retries), 'status', blocked ? 'blocked' : field(text, 'status'));
  writeFileSync(file, text);
  return { retries, blocked };
}

export function appendNote(cfg, dir, id, note) {
  const file = pathOf(cfg, dir, id);
  writeFileSync(file, `${readFileSync(file, 'utf8')}\n${note}\n`);
}
