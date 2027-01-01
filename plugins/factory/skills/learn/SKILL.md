---
name: learn
description: Turn a repeated mistake or annoyance into structure: a check, a test or a lint, not another line of prompt.
argument-hint: [the mistake]
disable-model-invocation: true
allowed-tools: Bash(node "${CLAUDE_PLUGIN_ROOT}/engine/bin/factory.mjs" *)
---
Mistake: $ARGUMENTS

Pick the cheapest enforcement that works, in this order: the architecture makes it impossible; a type; a lint whose message names the fix; a test; a check in factory.json. Only when none can express it, add one line to `.factory/principles.md`.
Then prove it: plant the mistake on purpose, run `factory check`, and show that the new check fails on it. Remove the planted bug and show the check passes. Log it with `factory decision`. If the mistake cannot be planted and caught, say so instead of claiming it is enforced.
