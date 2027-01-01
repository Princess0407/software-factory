---
name: design
description: Wireframe stage for a UI task. Builds an HTML (web) or text-grid (TUI) wireframe against tokens and add-on packs, checks it with a judge, freezes it after one human approval.
argument-hint: [design name]
disable-model-invocation: true
allowed-tools: Bash(node "${CLAUDE_PLUGIN_ROOT}/engine/bin/factory.mjs" *)
---
The engine is `node "${CLAUDE_PLUGIN_ROOT}/engine/bin/factory.mjs"`. Below it is written `factory`. Design name: $ARGUMENTS (default: the `design:` field of the current task).

Use this only when the task has a UI surface. Non-UI work (training, pipelines, libraries) never needs it.

1. `factory design new <name> --surface web|tui` if it does not exist. Files land in `.factory/design/<name>/`.
2. Read `brief.md`, any reference images the human put in that folder (for example a ChatGPT wireframe or a screenshot), and every add-on pack that applies (`factory addon list`, then `.factory/addons/*/ADDON.md`). Write anything you learn back into `brief.md` so it is not lost.
3. Fill `tokens.css` (colours, spacing, radius, type) first. Every wireframe uses only those tokens.
4. Draw the wireframe: web is one self-contained `wireframe.html` linking `tokens.css`, real copy, every screen and state the brief names (empty, loading, error). TUI is `wireframe.txt`, one text grid per screen at the target terminal size. If the human supplied an image, reproduce its composition and extend it; do not redesign it.
5. Spawn the `factory:judge-ux` agent with the design folder path, the brief and the reference. Fix its one required fix, at most twice. Record it with `factory judge record <task id> ux pass|fail "<fix>"`.
6. `factory design propose <name>`. This locks the hashes. Then STOP and tell the human, in three lines, what to open and how to approve: `factory design approve <name>` (or `factory design reject <name> "<why>"`). This is the only pause in the whole flow.
7. After approval the design is frozen and `design-lock` fails if any frozen file changes. Build to the frozen files. Where Playwright or a terminal-snapshot tool exists, capture screenshots of the built result into the task's evidence and tick the card's screenshot item with `factory task accept`.
