---
name: go
description: Run the software factory on this repo. Reads the current state, plans cards from what you type, builds, verifies and only stops for a real decision.
argument-hint: [what to build or fix; leave empty to continue where the repo left off]
disable-model-invocation: true
allowed-tools: Bash(node "${CLAUDE_PLUGIN_ROOT}/engine/bin/factory.mjs" *)
---
The engine is `node "${CLAUDE_PLUGIN_ROOT}/engine/bin/factory.mjs"`. Below it is written `factory`.

Current state (read before anything else):
```!
node "${CLAUDE_PLUGIN_ROOT}/engine/bin/factory.mjs" status || true
```

Request: $ARGUMENTS

## Start
1. No factory.json: Read `${CLAUDE_PLUGIN_ROOT}/skills/init/SKILL.md`, follow it, then continue here.
2. Arm the stop gate: `factory run arm --session ${CLAUDE_SESSION_ID}` and add `--brief` when the request above is not empty.
3. Read `.factory/principles.md` and `.factory/goals.md` if they exist. They decide trade-offs so you do not ask.

## Plan (only when the request is not empty)
- Write the fewest cards that each have an observable outcome: `factory task new "<title>" --risk low|medium|high [--surface web|tui --design <name>]`, then fill Goal, Acceptance, Oracle, Out of scope in the card file.
- Every Acceptance line is `- [ ] <outcome> :: check=<name>` or `:: evidence=<kind>`. If no existing check can prove the outcome, write that check first and add it to factory.json with Edit (never Write, never the git field). Run it and confirm it fails on the current tree. A check that was never red proves nothing.
- Risk: high for data, auth, money, scoring or anything hard to undo; medium for ordinary behaviour; low for docs and cosmetic edits.
- UI cards get `--surface` and `--design`. Read any add-on pack for that surface (`factory addon list`, files under `.factory/addons/`).
- `factory task set <id> planned` refuses a card with no provable acceptance. Fix the card, not the gate.

## Work loop
Repeat: run `factory status`, do exactly the `next:` action, repeat. Rules:
- Make the smallest change that meets the Acceptance. Match the code around it. Never revert or reformat the human's uncommitted changes.
- While iterating run only the relevant check (`factory check <name>`). Run all of them (`factory check`) before you finish.
- Two failed attempts with the same cause: run `factory task fail <id>`, stop, and tell the human the assumption both attempts shared.
- UI work: follow `/factory:design`. Stop only at the design approval it describes.
- Medium and high risk: before review, spawn the judge agents as `/factory:judge` describes. One required fix per failing lens, max two rounds.
- When status says `factory task set <id> review`, run it. If it refuses, its message lists what is missing. Then continue with the next card or stop.

## When you may ask the human
Only for: design approval at freeze; a task blocked after two failures; a secret, credential or paid service you cannot get; an irreversible action (push, data loss, deleting the human's files); an ambiguity where a wrong guess is irreversible. Everything else you decide: follow principles.md and goals.md; if they are silent choose the reversible, smaller option, and record it with `factory decision "<what and why>"`. Never ask "should I continue".

## Hard limits
No git writes unless factory.json says `"git": "local"`, and never push, pull, fetch, reset, stash or use gh or GitHub tools. No AI attribution anywhere. No Agent Teams. Do not narrate tool calls.

## Finish
Final message, at most six lines: what changed, the `factory report` verdict, any evidence items the human should look at, decisions logged, and the card waiting in review.
