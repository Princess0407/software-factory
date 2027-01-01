---
name: judge
description: Run the judge panel on a task: independent read-only reviewers for correctness, boundaries and (UI) fidelity. Each records a pass or fail with one required fix.
argument-hint: [task id]
disable-model-invocation: true
allowed-tools: Bash(node "${CLAUDE_PLUGIN_ROOT}/engine/bin/factory.mjs" *)
---
The engine is `node "${CLAUDE_PLUGIN_ROOT}/engine/bin/factory.mjs"`. Below it is written `factory`. Task: $ARGUMENTS (default: the current task in `factory status`).

1. Read the card's `risk` and `surface`. Lenses required: low none; medium `correctness`; high `correctness` and `boundaries`; add `ux` when the surface is web or tui.
2. Run `git diff` into `.factory/evidence/diff.patch` and make sure `factory report` has just run.
3. Spawn one agent per required lens, in parallel, as `factory:judge-correctness`, `factory:judge-boundaries`, `factory:judge-ux`. Give each only: the card path, `.factory/evidence/diff.patch`, `.factory/evidence/latest.json`, the design folder for ux, and this exact engine command for recording. Do not give them your reasoning or your conclusions.
4. A judge blocks only with a defect it can reproduce or cite by file and line. It records `factory judge record <id> <lens> pass|fail "<the one required fix>"`.
5. On any fail: apply the required fix, rerun the checks, rerun only the failed lens. Two rounds at most. A second fail goes to the human with both verdicts.
6. Disagreement between lenses is the human's call. Report it; do not average it.
