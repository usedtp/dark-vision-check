# Dark Vision Check: guide for agents

Foundry VTT v14 module for dnd5e 6.x: checks every token can see in the dark by the 2024 rules, fixes the setup, and prompts a character who cannot see. Entry point: scripts/main.mjs. Read only the lines you need from docs/LEARNINGS.md (`grep -n -i "<topic>" docs/LEARNINGS.md`), and add a line there for every bug you find or rule you learn.

## Files
- `rules.mjs`: pure 2024 rules (species, senses, light items, spells). No Foundry objects; tested with no mock.
- `snapshot.mjs`: reads a token, its actor and the canvas into plain data for rules.mjs.
- `check.mjs`: runs checks (GM only), hook triggers, card button handlers. `actions.mjs`: fixes, lights, override.
- `cards.mjs`: prompt and report cards; only GM-made cards get working buttons.
- `copy.mjs`: dry-run handover (only one copy of the module acts). `diag.mjs`: usedtp Logger template, never edit.
- `selftest.mjs`: live self-test, run by usedtp Logger in the GM's browser. `fixtures.mjs`: its last step saves real dnd5e data to Data/usedtp-logs/dark-vision-check/fixtures.json; copy that file to tests/fixtures/dark-vision-check.json and tests/fixtures.test.mjs checks the module reads it as Foundry did.

## Tests
- Before writing or changing a test, read the usedtp testing guide: /mnt/project-files/foundry-testing/TESTING-GUIDE.md (Claude Doc: https://claude.ai/artifact/TJCWSHSujXQnfueRP3ZG67, section "Testing guide").
- `npm install` once. `npm run check` runs exactly what CI runs (syntax, lint, tests, module.json, coverage floor) and prints only problems.
- One file: `node --test --test-reporter=spec tests/<name>.test.mjs`; one test: add `--test-name-pattern "<part of the name>"`.
- Setup: `setup()` from tests/helpers/env.mjs, before importing scripts/. It is test kit v2 (`installWorld` from usedtp-logger/test-kit) plus this module's builders: `env.token({ items, senses, source, owners, scene })`, `env.card(data, userId)`, `env.onCanvas(token, { light, darkness })`, `env.offCanvas()`, `env.tick(ms)`. setTimeout is faked for the whole file.
- Never mock `game`, `Hooks`, `canvas` or documents in a test file. A missing Foundry piece goes into the helper with a `KIT-GAP:` comment.
- Anything only real Foundry or dnd5e knows (data shapes, the light test, the Darkness spell) is a live self-test step, not a mock.
- Live self-test steps: write new ones with `t.check` (the list form: place, do, expect, never; usedtp-logger README, "Live steps: the list form"), copied from the closest passing step (`node node_modules/usedtp-logger/ci/live-steps.mjs --like "<words>"`). CI step livesteps refuses fixed waits (setTimeout, pause, sleep) in live step files and any rise above live-steps-baseline.json. A new kind of live fault is fixed in the kit, not with a note here.

## Rules for changes
- CI also breaks your changed lines in scripts/ on purpose (9 in 10 must make a test fail, inside the check's usual time), and a CHANGELOG fix line needs a test that fails on the code before the fix and must end with `(why: <cause>)`, one of the causes in usedtp-logger ci/breakcheck.mjs `WHY`. Test fault counts in test-quality-baseline.json only go down (`node node_modules/usedtp-logger/ci/test-quality.mjs --write` after lowering one). The issue "Breaks no test caught (nightly)" lists breaks you must catch when you change those files.
- New code that reads a token's position, picks the active GM, checks what a player can see, saves a file, whispers the GMs or looks up 2024 content uses `UsedtpLogger.doors` (usedtp-logger README, "Doors"). CI counts the raw uses left in scripts/ (test-quality-baseline.json, raw* kinds); they only go down.
- Branch and PR; merge only after the "check / check" CI job passes. Every release keeps its tag, zip and manifest.
- Module code changes: version in module.json and a `## x.y.z` CHANGELOG entry in the same PR. Test-only changes: no release.
- No player character names anywhere (code, tests, docs, commits).
- Logging: `import { log } from "./diag.mjs"` and call `log()` at use time.
