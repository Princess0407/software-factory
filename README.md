# software-factory

A Claude Code plugin that turns any repo into a small software factory. You type `/factory:go "what you want"`. The agent reads the repo's state, writes task cards with provable acceptance criteria, builds, and keeps going until scripts say it is done or a real decision needs you. Push is always yours.

Design rule: move judgment into checks. Tokens go to verification, not to re-generating and re-explaining.

## Install

From a clone of this repo (before you publish it):

    claude plugin marketplace add /path/to/software-factory
    claude plugin install factory@software-factory

From GitHub once you have pushed it:

    claude plugin marketplace add <your-github-user>/software-factory
    claude plugin install factory@software-factory

Needs Node 20 or newer on PATH. No npm install.

## Use

In any repo, start Claude Code and run:

- `/factory:init` once per repo. Detects checks, installs git guards, interviews you once for principles, goals and research rules, offers add-on packs.
- `/factory:go "<what to build or fix>"`. Empty argument continues where the repo left off.
- `/factory:status` shows the state and the one next action.
- `/factory:design`, `/factory:judge`, `/factory:learn` are called by `go` but you can run them alone.

Nothing in the plugin runs `git push`, `gh` or GitHub tools, and nothing adds AI trailers. Commit and push yourself, after `factory report` says PASS.

## How it works

1. Task cards (`.factory/tasks/NNN-*.md`). Every Acceptance line is `:: check=<name>` or `:: evidence=<kind>`. `task set planned` refuses a card without provable acceptance. This is what stops "done" meaning "I stopped".
2. Oracle first. A new check must be seen failing on the current tree before the fix.
3. One engine command, `factory status`, gives a single next action per phase: plan, design, build, verify, evidence, judge, finish.
4. Stop gate. `/factory:go` arms a run. If the agent tries to stop while the task is unfinished, a Stop hook sends it back with the next action, at most `stopCap` times per run (default 3, set in factory.json). After that it writes the blocker into the card and lets go, so it cannot burn tokens forever. Ordinary sessions are never held.
5. Review gate. `task set review` fails unless every check is a fresh PASS, every evidence item is ticked, and the judges the risk requires have passed. Low: none. Medium: correctness. High: correctness and boundaries. UI adds ux.
6. Design freeze (web and TUI). Wireframe as HTML or a text grid against `tokens.css`, judged, then proposed. You approve once with `factory design approve <name>`. The files are hashed; the `design-lock` check fails if they change afterwards.
7. Add-on packs. A folder with `ADDON.md` in `.factory/addons/<name>/` that the agent must read before design or build on matching surfaces. `cli-kit` is built in (terminal spinners and bars). Make your own: copy a folder with an `ADDON.md` and run `factory addon add <folder>`.
8. Decisions. `.factory/principles.md` and `goals.md` answer trade-offs so the agent does not ask. Anything else reversible it decides and logs in `.factory/decisions.md`.
9. Guard (PreToolUse hook). Blocks git writes, `gh`, GitHub MCP tools, AI attribution, edits to Claude Code settings, disabling the plugin and changing `"git"` in factory.json. `"git": "local"` in factory.json lets the agent add, commit, switch and branch; push stays blocked in both modes.

## Limits you should know

- The guard matches command text. A determined agent can get around text matching. The pre-push git hook and not having push credentials in the agent's shell are the real barrier.
- `gh` is blocked by token, so a path containing a folder named gh is blocked too.
- Judges run in the same session's models (`sonnet` for the bundled agents). They are read-only but still an LLM. They catch reproducible defects; they do not prove correctness.
- STALE uses file modification times and needs git. A content fingerprint, `check --fast`, and a TIMEOUT state are specified in `docs/prompts/kernel-hardening.md` for Claude Code to implement.
- Not built: pixel or region diff against reference screenshots, automatic screenshot capture, the merge queue and multi-platform "Lander" from Lauren Tan's write-up (the factory stops at a reviewed working tree on purpose).
- Hook and skill behaviour follows the Claude Code docs as read on 2027-01-01. `allowed-tools` patterns for the engine command were not tested in a live session; if you are prompted for each engine call, add a permission rule for `node *factory.mjs*`.

## Develop

    npm test

Layout: `plugins/factory/` is the plugin (skills, agents, hooks, engine, add-ons). `test/` holds the tests. `.claude-plugin/marketplace.json` makes the repo installable.
