---
name: status
description: Show where this repo stands in the software factory and the one next action. Read-only.
disable-model-invocation: true
allowed-tools: Bash(node "${CLAUDE_PLUGIN_ROOT}/engine/bin/factory.mjs" *)
---
```!
node "${CLAUDE_PLUGIN_ROOT}/engine/bin/factory.mjs" status || true
node "${CLAUDE_PLUGIN_ROOT}/engine/bin/factory.mjs" task list || true
node "${CLAUDE_PLUGIN_ROOT}/engine/bin/factory.mjs" run show || true
```
Report this to the human in at most five lines. Change nothing.
