import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const read = (dir, f) => (existsSync(join(dir, f)) ? readFileSync(join(dir, f), 'utf8') : '');

// Guesses only. The init skill must run each suggestion once and keep what exits 0 on the current tree.
export function detect(dir) {
  const out = [];
  const add = (name, cmd, why) => out.push({ name, cmd, why });
  const pkg = read(dir, 'package.json');
  if (pkg) {
    const pm = existsSync(join(dir, 'pnpm-lock.yaml')) ? 'pnpm' : existsSync(join(dir, 'yarn.lock')) ? 'yarn' : existsSync(join(dir, 'bun.lockb')) ? 'bun' : 'npm';
    const scripts = JSON.parse(pkg).scripts ?? {};
    for (const s of ['lint', 'typecheck', 'test', 'build']) if (scripts[s]) add(s, `${pm} run ${s}`, `package.json script "${s}"`);
  }
  const py = read(dir, 'pyproject.toml') + read(dir, 'setup.cfg') + read(dir, 'pytest.ini');
  if (py || existsSync(join(dir, 'tests'))) {
    if (/pytest/.test(py) || existsSync(join(dir, 'tests'))) add('tests', 'pytest -q', 'pytest config or tests/ folder');
    if (/\[tool\.ruff/.test(py) || existsSync(join(dir, 'ruff.toml'))) add('lint', 'ruff check .', 'ruff config');
    if (/\[tool\.mypy/.test(py) || existsSync(join(dir, 'mypy.ini'))) add('types', 'mypy .', 'mypy config');
  }
  if (existsSync(join(dir, 'Cargo.toml'))) {
    add('tests', 'cargo test', 'Cargo.toml');
    add('lint', 'cargo clippy -- -D warnings', 'Cargo.toml');
  }
  if (existsSync(join(dir, 'go.mod'))) {
    add('tests', 'go test ./...', 'go.mod');
    add('lint', 'go vet ./...', 'go.mod');
  }
  const ci = existsSync(join(dir, '.github', 'workflows')) ? '.github/workflows' : null;
  return { suggestions: out, ci };
}
