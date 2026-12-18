# Changelog

## 1.9.2
- Live self-test only: the check that no prompt card appears on the self-test scene now watches the whole 1.5 seconds, instead of waiting a fixed time and looking once. Play is unchanged.
- Needs usedtp Logger 1.17.0, whose test kit runs the self-test only once Foundry has loaded and its page is in view, keeps the screen on during the run, and can run each suite 3 times to find unsteady steps.

## 1.9.1
- 2024 rules fix: Robe of Eyes now gives Darkvision and Truesight, both 120 feet, as in the 2024 Dungeon Master's Guide. The module had the 2014 robe (Darkvision and seeing Invisible creatures only), so a token wearing it was not given Truesight and could be wrongly prompted for light in magical Darkness.
- New check: a sight item whose effects give only some of its senses (for example a Robe of Eyes made for the 2014 rules, with no Truesight) is reported, and the fix adds the missing senses.
- Live self-test: the Devil's Sight step now takes the invocation from dnd5e's 2024 compendiums only. Before, it searched every compendium and could pick the 2014 one. New step "robe" puts dnd5e's 2024 Robe of Eyes on a test human, applies the check's fix if the item lacks a sense, and checks the wearer ends with Darkvision and Truesight 120 feet.
- Needs usedtp Logger 1.16.0 (its self-test kit finds 2024 content only).

## 1.9.0
- New: casting dnd5e's own Darkness spell now makes magical Darkness for this module (2024 PHB: Darkvision can't see through it). dnd5e 6.1.2 makes only the spell's 15-foot area on the map; a token inside it with Darkvision alone is prompted for light, while Devil's Sight and the other exceptions still see. The module knows the spell by its identifier "darkness" (or the area's name if the spell was deleted) and never changes or removes the area. Casting, moving or ending it checks the scene again. Other spells' areas and hand-drawn areas are not Darkness.
- Live self-test: new step "castdarkness" casts dnd5e's real Darkness spell over the test Dwarf, checks its Darkvision is blocked, removes the area and checks it sees again.

## 1.8.3
- Live self-test: new step "devilsight". It puts a darkness source over a test Warlock, checks the Warlock is prompted for light, then gives it Devil's Sight (dnd5e's own item when the compendium has one) and checks it sees with no prompt. This replaces a check done by hand.
- Corrected in the README: casting dnd5e's Darkness spell places only its 15-foot area (dnd5e 6.1.2 data), not a darkness source. A token counts as in magical Darkness once the GM places a darkness light over that area.

## 1.8.2
- Levels 1 to 20: Devil's Sight (Warlock, level 2+) now sees in magical Darkness and with no Darkvision on the sheet, so the Warlock is no longer prompted for light inside a Darkness spell. A Devil's Sight feature with no effect gets a Darkvision 120 fix.
- Witch Sight (Warlock, level 15+) is known: a missing Truesight 30 effect is reported and can be fixed.
- Shadow Arts (Warrior of Shadow, level 3) sees inside magical Darkness, with a report note that it only sees in its own.
- Tests at levels 1, 5, 11 and 20 for these and for Daylight's 3rd-level slot.

## 1.8.1
- GM report: the DM override button shows only on a token that cannot see in the dark by itself. Tokens that already see by Darkvision, Blindsight or Truesight no longer get it.
- The report buttons at the foot of each card now read "Report a problem to usedtp Logger: Bug / Not what I expected", so they no longer look like an error message.

## 1.8.0
- Unconscious creatures drop their light (SRD 5.2: an Unconscious creature drops whatever it is holding). A lit torch, lamp, lantern, candle or Gem of Brightness becomes a scene light on the token's square, still lit, and the token's light goes out. The GM's card has Give it back (once the creature is no longer Unconscious) and Put it out. With Light Upkeep on, the light on the ground still burns out. New setting "Unconscious creatures drop their light", on by default.
- An Unconscious token is not prompted for light.
- Self-test: a new "drop" step knocks the test human out with a lit torch and gives it back.

## 1.7.0
- Party summary: when the GM opens or activates a dark scene, the report starts with who can see in the dark, who needs light, the light the party carries (torches and lamps with their count, light spells, scrolls) and what is lit now. It is posted even when nothing is wrong. New setting "Party summary when a scene is dark", on by default.
- Self-test: a new "summary" step reads the summary from the test dwarf and human.

## 1.6.0
- Self-test: a new "fixtures" step saves the test human's and dwarf's real Foundry and dnd5e data (actor, species, items, spells, token, and what the module read from them) to Data/usedtp-logs/dark-vision-check/fixtures.json. Copied into the repo, it lets the Node tests check the module against real dnd5e data instead of guessed shapes. The step leaves the test actors as it found them: the goggles go back off and the spells it added are removed.

## 1.5.1
- Auto-fix no longer turns on dnd5e's sense-to-vision sync by itself. It changes a world setting, so the report gives it a Fix button, and Fix all sets it once however many tokens need it.
- Auto-fix works through tokens one at a time.
- Open prompt cards are kept in an index, so token, actor, item and effect updates no longer scan the chat log, and do nothing at all when no prompt is open.
- More tests: light and darkness at a spot, which tokens are checked, and when a report is posted.
- README: usedtp Logger 1.9.0 or newer is required (since 1.4.0).

## 1.5.0
- usedtp Logger dry run: a branch of this module can be tested in a live world before it is merged. While the dry run lasts only the branch copy acts; afterwards only the installed copy does. Dry-run a branch only in a world that runs 1.5.0 or newer.
- Self-test is split into features (dark, card, torch, goggles, override, tremorsense, fixes), so one can be rerun alone. A new step presses the torch button on a real prompt card.
- Self-test cleanup removes only cards a GM made.

## 1.4.0
- Needs usedtp Logger 1.9.0 or newer. Logging goes through the logger's shared adapter; reports carry the logger's own record of this module's recent calls instead of a copy kept here.
- Without usedtp Logger, a report now says it was not saved (it used to say "queued").
- Self-test scenes are recognised by asking usedtp Logger, not by copying its folder name.
- Card text is escaped with Foundry's own escapeHTML. No visible change.

## 1.3.0
- Rules: a token in a darkness source (the 2024 Darkness spell) is in magical Darkness. Darkvision does not see there and nonmagical light does not light it; Blindsight, Truesight and magical light still work. Options that cannot help are blocked on the card.
- Rules: an item that needs attunement is no longer attuned by the card. 2024 DMG: attuning takes a Short Rest. The option shows, blocked, until the character is attuned.
- Rules: Robe of Eyes gives Darkvision 120 ft and seeing Invisible creatures within 120 ft (token detection "See Invisibility"), not Truesight. A Robe of Eyes fix made by an older version added Truesight 120; remove that change from the item's effect by hand.
- Rules: light spells go out when their duration ends (Light and Daylight 1 hour, Produce Flame and Flame Blade 10 minutes, Dancing Lights 1 minute), with or without Light Upkeep. Leveled spells are blocked on the card when no slot of their level or higher is left.
- Fix: when the GM is viewing another scene, players no longer get a "you cannot see" card that the light test could not back up. The report says "Not on your canvas", and the check runs again when the GM views the scene.

## 1.2.0
- Security: card buttons work only on cards a GM made. A player could post a chat message that looked like this module's report or prompt; a GM pressing Fix, Fix all or an option on it changed whatever that message named. Such cards now get no working buttons.
- Cards keep only ids (token, item, effect, problem). Each button works out what to do from a fresh check at the moment it is pressed, so an old card cannot apply a fix or option that no longer fits. A stale button says the card is out of date.
- GM buttons (override, clear override, scene override, recheck, light the scene, Fix, Fix all) refuse in a player's browser.
- Fix all touches only tokens on the report's own scene.

## 1.1.3
- Self-test only: finds items and walls by name or position, not by the order they were made in. No change to the module.

## 1.1.2
- Fix: after a move, the light test used where the token was drawn, not where it ends up. On Foundry v14 a token's position follows its move animation, and a long move is still sliding when the check runs. A token walking from light into the dark could be checked at a lit spot on the way (no prompt), or the other way round. The check now uses the saved position and elevation.

## 1.1.1
- Automatic checks skip scenes in the "usedtp self-test" folder. No more Dark vision cards from other modules' self-tests. Manual checks still work there.

## 1.1.0
- Daylight: a spot at or below darkness 0.25 (new setting) counts as lit. Nobody is prompted there, whatever the scene's Global Illumination is.
- The GM report notes a daylight scene with Global Illumination off and offers a button to turn it on.

## 1.0.0
- First release for Foundry v14 (build 370) and dnd5e 6.1.0.
- Checks species Darkvision against the 2024 PHB, the senses on the sheet, and the token's vision and detection modes.
- Prompts a character who cannot see in the dark: wear a sense item, light a torch, lamp, lantern or candle, cast a light spell or read a scroll.
- Tremorsense is not sight (2024 PHB glossary). A token with only Tremorsense is still prompted for light; the card says what its Tremorsense still does. The setup check makes sure the token has the Feel Tremor detection mode. Setting "Tremorsense counts as able to see" (off) skips the prompt.
- DM override: Darkvision out to a set range, full sight, or the whole scene.
- GM report card with Fix, Override and Check again.
- Diagnostics, reports and the live self-test go through usedtp Logger.
