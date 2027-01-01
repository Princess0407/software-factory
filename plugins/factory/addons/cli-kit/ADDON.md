---
name: cli-kit
applies_to: tui,cli
summary: typed-character loading bars and agent spinners (github.com/benjilx/cli-kit, MIT)
source: https://github.com/benjilx/cli-kit
---
# cli-kit add-on

What it is: 24 loading bars and 23 "agent" spinners drawn only with typed characters. Python and Node, with every frame and its speed in `spinners.json`. MIT licensed.
What it is not: a layout, colour or typography system. It only covers progress and activity indicators. Layout still comes from the frozen wireframe and `tokens.css`.

## Get the files (human step)
The agent cannot clone. Run once in the repo:

    git clone https://github.com/benjilx/cli-kit .factory/addons/cli-kit/vendor

Then copy `LICENSE` with anything you vendor into the app and keep its notice.

## How to use it in a TUI task
1. Read `vendor/spinners.json` and `vendor/README.md`. Pick spinners by meaning, not looks. Available names include `thinking`, `searching`, `reading`, `writing`, `runningTests`, `retrying`, `reviewing`, `connecting`, `rateLimited`, `waitingForYou`, `done`.
2. Map each long-running operation in the app to exactly one spinner name and write the mapping in the task card's Oracle section. Example: fetching a job board is `searching`, scoring is `thinking`, a failed fetch being retried is `retrying`.
3. Drive the frames from `spinners.json` with the TUI framework's own timer. Do not add cli-kit as a runtime dependency. Copy the JSON and keep the licence notice.
4. Every spinner ends on its `done` frame or an explicit failure line. Never leave one spinning after the work stopped.
5. Turn animation off when output is not a TTY or `CI` is set, as cli-kit does. Show the static last frame instead.
6. Bars are at least 20 characters wide.

## Checks this pack adds
- The TUI golden snapshot must render spinners at a fixed frame (the `done` frame), never a moving one.
- No more than one animated element per screen region.
