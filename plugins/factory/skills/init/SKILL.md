---
name: init
description: Set the software factory up in this repo once: detect checks, install git guards, interview for principles and goals, pick add-on packs.
disable-model-invocation: true
allowed-tools: Bash(node "${CLAUDE_PLUGIN_ROOT}/engine/bin/factory.mjs" *)
---
The engine is `node "${CLAUDE_PLUGIN_ROOT}/engine/bin/factory.mjs"`. Below it is written `factory`.

1. `factory init` (skip if factory.json exists).
2. `factory detect`. Read the CI workflow it names, if any, and prefer those commands. Run each candidate once on the current tree. Keep only the ones that exit 0, plus any that fail for a reason that is the repo's real state (say which). Add them to `checks` in factory.json with Edit. Give slow suites `"timeout": <seconds>`.
3. If the repo has a web or terminal UI, set `"surfaces"` accordingly and add `{ "name": "design-lock", "builtin": "design-lock" }` to checks.
4. `factory hooks install` when the folder is a git repo. Tell the human it blocks AI trailers in commits and makes pushes human-only.
5. Read README and CLAUDE.md first, then interview once with AskUserQuestion, asking only what the repo cannot answer (max four questions per round):
   - design principles: how to choose between two good options, defaults, things that must never happen
   - project goals: what matters most and how each is measured
   - empirical research: how to test an idea before building it
   Write three files of at most one page each: `.factory/principles.md`, `.factory/goals.md`, `.factory/research.md`. Ask, don't guess. If nobody can answer (unattended), write sensible defaults and mark each "(default, unconfirmed)".
6. UI repos: run `factory addon list` and offer the packs that apply. Install chosen ones with `factory addon add <name>`. Tell the human about any human-only step a pack lists.
7. Show `factory status` and the three files' headings. Stop.
