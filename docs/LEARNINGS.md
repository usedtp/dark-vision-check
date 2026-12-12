# Learnings for agents working on dark-vision-check

One line each: what happens, what to do, date, how checked. Shared usedtp facts (CI, test kit, logger API, v14 sockets and queries) are in usedtp-logger docs/LEARNINGS.md; read that first.

## CI and tests
- CI is the shared usedtp workflow, pinned by SHA in .github/workflows/check.yml (the `uses` SHA and `ci-ref`), and package.json pins the same SHA (bd31fd3 since Dec 11). Required status check name: "check / check". `npm install` once, then `npm run check` runs exactly what CI runs. (2026-12-11)
- Coverage floor is on: coverage-baseline.json holds each scripts/ file's line coverage, and `npm run check` fails if a file drops below it. After adding tests, raise the floor with `node node_modules/usedtp-logger/ci/coverage.mjs --write` and commit the file. selftest.mjs and main.mjs run mostly in live Foundry, so their floor stays low. (2026-12-11)
- If a PR shows no "check / check" run at all (GitHub sometimes drops the pull_request event), a run started by hand (workflow_dispatch) passes on the same commit but does not count for branch protection: the merge is still refused. Push the next real commit to the PR to start the pull_request run. Never push an empty commit or close and reopen the PR for this. (2026-12-12, PR 13)
- tests/helpers/env.mjs is test kit v2 (`installWorld`) plus this module's settings and builders: `env.token({ items, senses, source, owners, scene })` (an actor and a token on its own scene), `env.card(data, userId)` (a chat card made through ChatMessage.create, so hooks fire), `env.onCanvas(token, { light, darkness })` / `env.offCanvas()`, `env.tick(ms)`. Documents fire hooks and check permissions like Foundry. Call `setup()` before importing scripts. (2026-12-11)
- KIT-GAP list in tests/helpers/env.mjs (move into the kit): `Scene#isView`, `TokenDocument#isLinked`, `Actor#hasPlayerOwner`, iterable `game.users`, `game.time`, `_source` kept apart from live data, placeable `getCenterPoint`, `canvas.effects`. (2026-12-11)
- The helper passes this module to the kit as `modules: { "dark-vision-check": {...} }`, so main.mjs can put its api on `game.modules.get(MODULE_ID)` at init; tests load main.mjs and call `Hooks.callAll("init")` / `"ready"` (tests/handlers.test.mjs). The kit records `ui.notifications.warn` with type "warning", not "warn". (2026-12-12, handlers test failed until fixed)
- tests/fixes.test.mjs covers every fix in actions.mjs `applyFix` and the overrides; tests/handlers.test.mjs covers every GM card button, start-up and the api. What is left uncovered is error-catch blocks and dnd5e spell data (prepared, canPrepare), which the fixture self-test step will supply. (2026-12-12)
- setup() fakes setTimeout for the whole test file: with kit v2 every update fires hooks, and the module's debounced checks would otherwise fire for real between tests. Count scheduled checks with `t.mock.method(globalThis, "setTimeout")`, run them with `env.tick(ms)`. (2026-12-11)
- `actor.getActiveTokens()` finds tokens on the viewed scene only (Foundry and kit v2). Actor, item and effect hooks refresh a prompt only while its scene is viewed; tests must `env.onCanvas(token)` first. (2026-12-11, lows and triggers tests failed until fixed)
- The kit's `game.users.activeGM` is a getter; assigning it throws. Make a user GM and active instead. (2026-12-11, actions.test.mjs failed until fixed)
- Local check without GitHub: node --check each file, eslint 9 with usedtp-logger ci/eslint.config.mjs, `npm test`, then `node <usedtp-logger>/ci/check-module.mjs .`. (2026-12-11)
- A new live-only self-test step added to scripts/selftest.mjs lowers its coverage below the floor (6% vs 7%, `npm run check`). Put such steps in their own scripts/selftest-<name>.mjs and call them from selftest.mjs. (2026-12-12, npm run check)

## Cards (1.2.0)
- Players can create chat messages with any flags, so a card's flags are never trusted: the render hook wires buttons only when `message.author.isGM` (`trusted()` in cards.mjs), and `findPrompt` and report cleanup skip other cards. (2026-12-11, tests/cards.test.mjs)
- Cards store ids only: prompt options as `{ kind, itemId, effectId }`, report problems as `problemKey()` strings. Handlers in check.mjs (`cardHandlers`) re-run `checkToken` and pick the option or fix from the fresh result. Cards made before 1.2.0 stored whole objects; `freshProblem` turns those into keys too. (2026-12-11)
- No player request reaches the GM in this module: a player's option button acts on the player's own token with their own rights. So it does not use `UsedtpLogger.gm`; add it only if a player button ever needs GM rights. (2026-12-11, read of every handler)

## Vision rules (1.3.0)
- Foundry v14 has `canvas.effects.testInsideDarkness(point)` (checked in foundry-vtt-types 14.370, groups/effects.d.mts:173). snapshot.mjs calls it next to `testInsideLight`; any darkness source counts as magical Darkness. Unverified live: whether the dnd5e 6 Darkness spell places a darkness source this test sees. (2026-12-11) The self-test step "devilsight" (1.8.3) places a negative AmbientLight and checks testInsideDarkness sees it, so the next live run confirms the call itself. (2026-12-12) dnd5e source (release-6.1.2 spells24/2nd-level/darkness.yml) answers the other half: casting Darkness makes only a 15-ft template, no darkness source, so a cast Darkness counts as magical Darkness only once the GM places a darkness light over it. (2026-12-12, read the source)
- `evaluate()` treats a module light on the token (flag `lit`) as magical when it is a spell or a LIGHT_ITEMS entry with `magic: true`. Keep that flag on new magic light items. (2026-12-11)
- A prompt goes out only when the light test ran (`envKnown`): check.mjs `syncPrompt` returns early otherwise. Tests that expect a prompt must put the scene on the canvas: `env.onCanvas(token, { light, darkness })` in tests/helpers/env.mjs. (2026-12-11, actions.test.mjs auto-fix test failed until it did)
- Spell slots: `spellSlot(actor)` reads `system.spells.spellN.value` and `pact.level`. Unverified live against dnd5e 6.0.6 data. (2026-12-11)
- Test helper bug: `Object.assign(array, { filter: fn => array.filter(fn) })` makes filter call itself forever; arrays already have filter. The light-spell burn-out test failed (stack overflow caught by guard) until removed. (2026-12-11, tests/helpers/env.mjs)

## Logger adapter (1.4.0)
- scripts/diag.mjs is usedtp-logger templates/diag.mjs with only MODULE_ID and TITLE changed; check-module and tests/diag.test.mjs compare it. Do not add helpers there. The old 60-entry trace ring is gone: logger 1.9.0 adds the module's recent calls to a report. (2026-12-11)
- Self-test scenes: `UsedtpLogger.selfTest.isSandbox(scene)` (logger 1.8.1+), in check.mjs `isSelfTestScene`. The test helper's stub of it checks the folder name. (2026-12-11)
- Kit v2 sets `globalThis.UsedtpLogger` (forModule is the kit's logger stub; entries land in `env.logged`). tests/helpers/env.mjs replaces its `selfTest.isSandbox` with a folder-name check. (2026-12-11)

## Dry run and self-test (1.5.0)
- Bug: during a usedtp Logger dry run the installed copy and the branch copy both registered hooks, so every token change ran two checks and could post two cards. Source: review DV-5 pattern seen in light-cantrip 1.7.x. Fix: scripts/copy.mjs gates every hook with acting(); only one copy acts at a time.
- Bug: self-test cleanup deleted any chat card with our flag, so a player-forged card could make the GM's cleanup act on it. Source: 1.2.0 review of cards (DV-1). Fix: cleanup only touches trusted() cards.
- A dry run can only hand over to a copy that knows the handshake, so dry-run a branch only in a world already on 1.5.0 or newer.

## Lows (1.5.1)
- Bug: with Fix mode on auto, a scene load set dnd5e's senseVisionSync world setting once per token, all at once, and the GM never saw it first. Source: review DV-7. Fix: setting-sync is button-only; Fix all dedupes world fixes; auto-fix runs tokens in order.
- Bug: every token flag change (any module) and every actor, item and effect change scanned the whole chat log for prompts, wrapped in log().guard. Source: review DV-6. Fix: a tokenUuid -> message id index kept by postPrompt and the chat hooks; hot hooks return before anything else when no prompt is open; triggers use plain try/catch.
- Test kit: the helper's env.message now fires createChatMessage and deleteChatMessage like Foundry, so code that keeps an index sees cards made in tests.
- README still said usedtp Logger 1.1.2 after 1.4.0 raised the minimum to 1.9.0. Check the README requirement line whenever module.json's minimum changes.

## Fixtures (1.6.0)
- The self-test's last feature, "fixtures", saves Data/usedtp-logs/dark-vision-check/fixtures.json: per token the actor's stored data, the data dnd5e works out (senses, attunement, spell slots, species, item fields like prepared and canPrepare, suppressed effects), the token's sight, light and detection modes, and the live snapshot. Copy it to tests/fixtures/dark-vision-check.json; tests/fixtures.test.mjs rebuilds each token with `env.fromFixture` and checks snapshot.mjs reads it as it did in Foundry. Until the file is there those tests are skipped. (2026-12-12)
- JSON has no Infinity, and an unlimited sight or detection range is Infinity: fixtures.mjs writes it as the string "Infinity" and `readInfinity` turns it back. (2026-12-12)
- KIT-GAP: the kit's `toObject()` returns live data, not the stored `_source` Foundry returns, so in Node a capture's stored senses equal the live ones; the round-trip test sets both alike. (2026-12-12)
- Still live-only (no fixture can stand in): the light and darkness tests at a spot (canvas.effects), the Darkness spell's darkness source, and dnd5e's sense-to-vision sync. (2026-12-12)

## Party summary (1.7.0)
- A dark scene's report is posted even when nothing is wrong, so the GM sees the party at once. The report signature includes whether a summary is shown, so it still posts once per change; activating a scene clears the scene's last signature in check.mjs so each activation posts afresh. (2026-12-12, tests/summary.test.mjs)
- Test trap: card text goes through escapeHTML, so i18n data in a test card reads `&quot;qty&quot;:2`, not `"qty":2`. Match the escaped form. (2026-12-12, summary test failed until fixed)
- Test trap: a token with no senses on a dark scene needs a prompt, and a prompt alone posts a report. To test "no report", give the token Darkvision and a matching sight range, and make it an NPC so "no species" is not a problem. (2026-12-12, summary test failed until fixed)
- Self-test actors have no player owner, so the live summary step calls `partySummary` on real check results instead of reading the report card. (2026-12-12)

## Dropped light (1.8.0)
- Rule: SRD 5.2 Unconscious says "you drop whatever you're holding" and the condition gives Incapacitated and Prone. Read from a wiki copy of SRD 5.2 p.191 (new.dnd-wiki.org, Prone (5e24)), not the official PDF. (2026-12-12)
- Foundry stores ActiveEffect `statuses` as a Set; the test kit stores an array. Read it with `new Set(effect.statuses).has("unconscious")` so both work. (2026-12-12, tests/drop.test.mjs)
- The kit has no `effect.active`; check `!effect.disabled && !effect.isSuppressed` instead. (2026-12-12, tests/drop.test.mjs)
- An Unconscious token must not get the light prompt: syncPrompt closes it. Without that skip the prompt reopened the moment the light dropped. (2026-12-12, mutation check: 6 of 9 drop tests fail without the hook and skip)
- Live only: whether dnd5e 6.x applies Unconscious at 0 HP by itself, and whether a v14 AmbientLight built from the token's light config looks the same. The self-test "drop" step checks the toggle path and the light radii. (2026-12-12, inferred until the live run)

## Report fixes (1.8.1)
- Bug from the first live run: the GM report put the DM override button on every token, also on ones that already see in the dark. Source: cards.mjs postReport built the button for every row. Now only rows with no sight sense get it. (2026-12-12, tests/summary.test.mjs fails without the fix)
- The report buttons read "Something wrong? Error / Unexpected"; pasted as text they looked like an error in the card. Not a code fault: they are the usedtp Logger report buttons. Relabelled. (2026-12-12, from the pasted live card)
- A party member is any player-owned token the check covers, so a real character with an odd token name is listed. Not filtered. (2026-12-12)

## Levels 1 to 20 (1.8.2)
- The module never reads a level number: senses come from dnd5e's derived ranges and spell slots from `system.spells`, so level-gated features count once they are on the sheet. (2026-12-12, audit of rules.mjs and snapshot.mjs)
- Bug: a Warlock with Devil's Sight was prompted for light inside a Darkness spell, because evaluate() drops Darkvision in magical Darkness and did not know Devil's Sight. Source: rules.mjs evaluate(), written for a level 3 party. Rule: PHB 2024 Devil's Sight "see normally in Dim Light and Darkness, both magical and nonmagical, within 120 feet" (D&D Beyond Warlock page). (2026-12-12, tests/levels.test.mjs fails without the fix)
- Bug: a Warrior of Shadow monk was prompted inside its own Darkness (Shadow Arts: "You can see within the spell's area when you cast it with this feature", D&D Beyond copy). The module cannot tell whose Darkness it is, so it counts and notes it. (2026-12-12, tests/levels.test.mjs)
- Sense fixes for class features use mode "upgrade" (max), never "add", so an auto-fix cannot stack on Darkvision dnd5e already gives. Umbral Sight text not confirmed from a fetched page, so it is left to dnd5e. (2026-12-12)

## Test kit 1.15.0
- Test kit pinned to usedtp-logger 1.15.0 (e2847d3), which now has what this repo's helper added as KIT-GAP lines (settings definitions, DialogV2, user targets and isActiveGM, wall defaults, grid measuring, Combat#scene, game.time and more); those lines are gone. A kit getter can still be overridden by setting it on the document (`actor.statuses = new Set(...)`). Move the pin to a newer logger commit the same way: package.json and check.yml together, then `npm install`. (2026-12-12, npm run check)
- A cast Darkness is a Region, not a light (dnd5e 6.1.2 module/canvas/template-placement.mjs, read 2026-12-12): name "<spell> [<user>]", shapes [{type "circle", x, y, radius in pixels}], flags.dnd5e {activity, item (uuid), origin, spellLevel}, no height. 1.9.0 reads it in snapshot.mjs (isCastDarkness, inCastDarkness) next to testInsideDarkness, and check.mjs re-checks the scene on createRegion, updateRegion and deleteRegion. (2026-12-12, tests/castdarkness.test.mjs: 4 of 5 fail with the change removed)
- The live step "castdarkness" casts dnd5e's real Darkness by replacing only TemplatePlacement.place (the map click), as flight-plan and light-cantrip do. Live-only lines are in selftest-castdarkness.mjs so selftest.mjs coverage holds. (2026-12-12)

## 2024 rules only (1.9.1)
- Rule: every rules value here comes from the 2024 PHB, DMG or Monster Manual; cite book and page next to it. Never search every compendium: self-tests use the logger kit's `t.find2024()`; CI step "2024 rules only" fails on a 2014 compendium or a 2014-only rules name. (2026-12-12)
- Bug: Robe of Eyes had the 2014 senses (Darkvision 120 plus See Invisibility, "not Truesight"). DMG 2024: "You have Darkvision and Truesight, both with a range of 120 feet." Source scripts/rules.mjs SENSE_ITEMS. Fixed in 1.9.1; items whose effects give only part of their senses are now reported (item-effect-short). (2026-12-12, grep of dmg-2024.txt)
- Bug: selftest-devilsight.mjs searched every dnd5e Item compendium for Devil's Sight, which includes the 2014 class features. Now `t.find2024`. (2026-12-12)
- Checked against the 2024 text and unchanged: species Darkvision (Dwarf and Orc 120; Aasimar, Dragonborn, Elf, Gnome, Tiefling 60; Goliath, Halfling, Human none), Darkvision spell 150 ft, Goggles of Night 60 (adds 60), Belt of Dwarvenkind 60, Devil's Sight 120, Torch 20+20, Candle 5+5, Lamp 15+30, Hooded Lantern 30+30, Bullseye 60+60 cone, Light 20+20, Produce Flame 20+20, Dancing Lights dim 10, Daylight 60+60, Flame Blade 10+10, Darkness 15-ft sphere. (2026-12-12, grep of phb-2024.txt and dmg-2024.txt)
