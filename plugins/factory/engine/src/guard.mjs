import { findRoot, loadConfig } from './config.mjs';
import { findAttribution } from './attribution.mjs';

const READ = new Set(['status', 'diff', 'log', 'show', 'rev-parse', 'ls-files', 'blame', 'describe', 'shortlog', 'grep', 'cat-file', 'ls-tree', 'rev-list']);
const LOCAL_EXTRA = new Set(['add', 'commit', 'switch', 'branch']);
const READ_BRANCH_FLAGS = new Set(['--show-current', '--list', '-l', '-a', '-r', '-v', '-vv', '--all', '--remotes']);
const OPTS_WITH_VALUE = new Set(['-C', '-c', '--git-dir', '--work-tree', '--namespace', '--exec-path']);

// Flatten quoting and shell separators so `bash -c "git push"` and `a && git push` both surface the git call.
const tokens = (cmd) =>
  cmd.replace(/\$\(|`/g, ' ; ').replace(/[;&|()\n]+/g, ' ; ').replace(/["']/g, ' ').split(/\s+/).filter(Boolean);

const basename = (t) => t.split('/').pop();

function gitCalls(t) {
  const calls = [];
  for (let i = 0; i < t.length; i++) {
    if (basename(t[i]) !== 'git') continue;
    let j = i + 1;
    while (j < t.length && t[j].startsWith('-')) j += OPTS_WITH_VALUE.has(t[j]) ? 2 : 1;
    const args = [];
    for (let k = j + 1; k < t.length && t[k] !== ';'; k++) args.push(t[k]);
    calls.push({ sub: t[j] === ';' ? '' : (t[j] ?? ''), args });
  }
  return calls;
}

const SETTINGS = /\.claude[\\/]+settings(\.local)?\.json/;
const WRITEISH = /(>|\btee\b|\bsed\b|\bmv\b|\bcp\b|\brm\b|\btruncate\b|\bperl\b|\bpython3?\b|\bnode\b|\bjq\b)/;

function decideBash(cmd, cfg) {
  if (cmd.includes('FACTORY_ALLOW_PUSH')) return 'only the human sets FACTORY_ALLOW_PUSH';
  if (SETTINGS.test(cmd) && WRITEISH.test(cmd)) return 'the agent may not change Claude Code settings';
  if (/\bclaude\s+plugin\s+(disable|uninstall|remove)\b/.test(cmd)) return 'the agent may not disable the factory plugin';
  if (/factory\.json/.test(cmd) && WRITEISH.test(cmd) && /"git"|\bgit\b.*local/.test(cmd)) return 'the agent may not change the git mode';
  const t = tokens(cmd);
  if (t.some((x) => basename(x) === 'gh')) return 'gh is off limits to the agent';
  const allowed = cfg.git === 'local' ? new Set([...READ, ...LOCAL_EXTRA]) : READ;
  const calls = gitCalls(t);
  for (const { sub, args } of calls) {
    if (sub === 'branch' && cfg.git === 'locked' && args.every((a) => READ_BRANCH_FLAGS.has(a))) continue;
    if (sub && !allowed.has(sub)) return `git ${sub} is not allowed in "${cfg.git}" mode`;
  }
  if (calls.some((c) => c.sub === 'commit') && findAttribution(cmd).length) return 'commit message carries AI attribution';
  return null;
}

const WRITE_TOOLS = new Set(['Write', 'Edit', 'MultiEdit', 'NotebookEdit']);

// Returns a reason string to block the call, or null to allow it.
export function decide(input, cfg) {
  const tool = input.tool_name ?? '';
  const ti = input.tool_input ?? {};
  if (/^mcp__.*github/i.test(tool)) return 'GitHub tools are off limits to the agent';
  if (tool === 'Bash') return decideBash(String(ti.command ?? ''), cfg);
  if (WRITE_TOOLS.has(tool)) {
    const path = String(ti.file_path ?? ti.notebook_path ?? '');
    if (SETTINGS.test(path)) return 'the agent may not change Claude Code settings';
    const body = [ti.content, ti.new_string, ...(ti.edits ?? []).map((e) => e.new_string)].filter(Boolean).join('\n');
    if (/(^|[\\/])factory\.json$/.test(path) && /"git"/.test(body)) return 'the agent may not change the git mode';
    const text = [ti.content, ti.new_string, ti.new_source, ...(ti.edits ?? []).map((e) => e.new_string)].filter(Boolean).join('\n');
    return findAttribution(text).length ? 'AI attribution in written content' : null;
  }
  return null;
}

export async function runGuard() {
  let raw = '';
  for await (const chunk of process.stdin) raw += chunk;
  let input;
  try {
    input = JSON.parse(raw);
  } catch {
    return 0; // unreadable hook input: don't brick the session
  }
  const root = findRoot(input.cwd || process.cwd());
  if (!root) return 0; // not a factory repo: stay out of the way
  let cfg;
  try {
    cfg = loadConfig(root);
  } catch {
    cfg = { git: 'locked' }; // broken config fails closed
  }
  const reason = decide(input, cfg);
  if (!reason) return 0;
  process.stderr.write(`factory guard: ${reason}\n`);
  return 2;
}
