# Prompt for Claude Code: harden the factory's check and report layer

Paste everything below into Claude Code, started inside this repo (the software-factory repo itself, not Cairn).

---

You are improving the check and report layer of this repo's engine: `plugins/factory/engine/src/check.mjs`, `report.mjs`, `git.mjs`, `state.mjs` and their tests in `test/`. Do not touch `guard.mjs`, `stopgate.mjs` or the plugin folders' skills except where a state name changes. Do not run any git write command. No AI attribution anywhere. Engine stays zero-dependency Node (>=20) and must run on Linux, macOS and Windows.

Work test-first. For each item: write the failing test, watch it fail, implement, watch it pass. Before you say done, plant one mutation per item (break the new behaviour on purpose) and show that a test fails, then restore it. `npm test` must pass at the end and you must paste its summary.

1. `factory check --fast`. A check in factory.json may carry `"fast": true`. `factory check --fast` runs only those. Each evidence record stores `mode: "fast"` or `"full"`. The report's verdict may be PASS only when every check's latest evidence has `mode: "full"`, so a fast run can never produce PASS by itself, even if every check is marked fast. Fast-only rows show as `FAST-ONLY` in the report and in `factory status`.

2. TIMEOUT state and suite limit.
   - A check killed by its timeout is recorded with `timedOut: true` and reported as `TIMEOUT`, never PASS. Today a command that exits 0 after being terminated can be recorded as a pass; prove that case with a test (a script that traps SIGTERM and exits 0).
   - Per-check `timeout` in seconds keeps working. Add a suite-level limit `suiteTimeout` (default 3600) that counts only time the machine was awake. Run checks asynchronously with a 1 second tick. If the gap between two ticks is more than 5 seconds, treat the gap as sleep and do not count it. Test this by injecting a fake clock into the limit logic rather than sleeping.
   - Kill the whole process tree on timeout on every platform (Windows needs `taskkill /T /F`; POSIX needs a process group).

3. Fingerprint-based STALE instead of mtimes.
   - Compute a fingerprint: sha256 over the sorted list of (path, content sha256) for every tracked and untracked, non-ignored file (`git ls-files -z --cached --others --exclude-standard`), excluding `.factory/`, plus the check's command string and timeout. Cache per-file hashes by (mtime, size) so a warm run on 5,000 files takes well under one second; show the timing in your summary.
   - Store the fingerprint in the evidence record when the check STARTS and compute it again when the check ENDS. If they differ, the record is marked `unstable` and reported STALE immediately (edits during a run).
   - A later report compares the current fingerprint to the stored one: different means STALE; changing the check command also means STALE; touching a file without changing its bytes does not.
   - Not a git repo: keep today's behaviour (no staleness check) and say so in the report.
   - Remove the mtime logic and its tests; replace them with fingerprint tests.

Acceptance, all of which must be demonstrable by a test: fast run cannot PASS; SIGTERM-trapping script is TIMEOUT; simulated 2 hour sleep does not trip a 1 hour suite limit; an edit during a run yields STALE; a touch without a content change stays PASS; editing the check command yields STALE.

Finish by updating README.md's limits section to match what now exists. Report what you verified and what you could not (for example Windows behaviour you could not run).
