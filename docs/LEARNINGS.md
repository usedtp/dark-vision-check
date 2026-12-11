# Learnings for agents working on dark-vision-check

One line each: what happens, what to do, date, how checked. Shared usedtp facts (CI, test kit, logger API, v14 sockets and queries) are in usedtp-logger docs/LEARNINGS.md; read that first.

## CI and tests
- CI is the shared usedtp workflow, pinned by SHA in .github/workflows/check.yml (the `uses` SHA and `ci-ref`). Required status check name: "check / check". Run `npm install` once before `npm test`; tests import the shared mock from the devDependency `usedtp-logger` (same SHA). (2026-12-11)
- tests/helpers/env.mjs adds what this module needs to the shared kit: chat cards with an author, `fromUuid`, scenes, and linked tokens whose actor has items and effects. Call `setup()` before importing scripts. (2026-12-11)
- The kit's `game.users.activeGM` is a getter; assigning it throws. Make a user GM and active instead. (2026-12-11, actions.test.mjs failed until fixed)
- Local check without GitHub: node --check each file, eslint 9 with usedtp-logger ci/eslint.config.mjs, `npm test`, then `node <usedtp-logger>/ci/check-module.mjs .`. (2026-12-11)

## Cards (1.2.0)
- Players can create chat messages with any flags, so a card's flags are never trusted: the render hook wires buttons only when `message.author.isGM` (`trusted()` in cards.mjs), and `findPrompt` and report cleanup skip other cards. (2026-12-11, tests/cards.test.mjs)
- Cards store ids only: prompt options as `{ kind, itemId, effectId }`, report problems as `problemKey()` strings. Handlers in check.mjs (`cardHandlers`) re-run `checkToken` and pick the option or fix from the fresh result. Cards made before 1.2.0 stored whole objects; `freshProblem` turns those into keys too. (2026-12-11)
- No player request reaches the GM in this module: a player's option button acts on the player's own token with their own rights. So it does not use `UsedtpLogger.gm`; add it only if a player button ever needs GM rights. (2026-12-11, read of every handler)
