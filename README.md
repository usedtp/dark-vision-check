# Dark Vision Check

Foundry VTT v14 (build 370) and dnd5e 6.1.0. Checks that every character can see in the dark the way the 2024 rules say, and prompts the ones who cannot.

Requires **usedtp Logger** 1.9.0 or newer (installed automatically as a dependency).

## Install
Manifest URL: `https://github.com/usedtp/dark-vision-check/releases/latest/download/module.json`

## What it does
1. **Checks the setup.** For each token: species Darkvision against the 2024 PHB, the senses on the sheet, token vision, sight range and detection modes.
2. **Fixes what is wrong** (or reports it, per the setting). Turning on dnd5e's sense-to-vision sync changes a world setting, so it is never done on its own: the report gives it a Fix button.
3. **Prompts a character who cannot see.** A token in Darkness with no Darkvision, Blindsight or Truesight gets a chat card, whispered to its player and the GM, with one button per thing on the sheet that would help.
4. **Lets the DM override.**

## Use
- **GM button:** Token controls > eye icon. Posts the report for the scene you are viewing.
- **Automatic:** when the GM opens a scene, a scene is activated or its lighting changes, a token is added, or a token moves.
- **Player card buttons**, in this order when the sheet has them:
  - Put on or switch on an item that grants a sense (Goggles of Night and the like). An item that needs attunement is shown but blocked until the character attunes to it on a Short Rest.
  - Light a Torch, Lamp, Lantern, Candle or glowing magic item. The token sheds the rule radius.
  - Cast a light spell or Darkvision. The system runs the spell and spends the slot. A leveled spell is blocked when no slot of its level or higher is left.
  - Read a Spell Scroll of one of those spells.
- **Party summary:** when the GM opens or activates a dark scene, the report starts with who can see in the dark (and by what sense), who needs light, the light the party carries (torches and lamps with their count, light spells, scrolls) and what is lit now. It is posted even when nothing is wrong, once per scene opening. The party is the player-owned tokens the check covers. A scene is dark when its darkness is above the daylight setting and Global Illumination is off or does not reach that darkness.
- **GM report card:** one line per token (what it sees by, lit or dark here, status), each problem, and buttons: Fix, Fix all, Override (only on a token that cannot see in the dark by itself), Remove override, Everyone sees on this scene, Check again.
- The card closes itself once the token can see.
- Automatic checks skip scenes in the "usedtp self-test" folder.
- A GM must be logged in. The checks run in the active GM's browser. The light test needs the GM to be viewing the scene. On any other scene the report says "Not on your canvas" and no new prompt goes to players; the check runs again when the GM views the scene.
- Only cards a GM made have working buttons. Each button checks the token again when pressed, so an old card cannot do something that no longer fits.

## Rules it applies

"Dark" means all of these: the darkness level at the token's spot is above the daylight setting (default 0.25), no light reaches the spot, and Global Illumination is off.

At or below the daylight setting everyone can see, so nobody is prompted. If such a scene has Global Illumination off, Foundry still shows players black where no light reaches. The GM report says so and has a button to turn Global Illumination on.

**Species Darkvision (2024 PHB)**

| Species | Darkvision |
|---|---|
| Aasimar, Dragonborn, Elf, Gnome, Tiefling | 60 ft |
| Dwarf, Orc | 120 ft |
| Elf with the Drow lineage | 120 ft |
| Goliath, Halfling, Human | none |

A species not in this table is checked against its own item.

**Light sources (2024 PHB, 2024 DMG)**

| Source | Bright | Dim beyond | With upkeep on |
|---|---|---|---|
| Candle | 5 ft | 5 ft | used up, 1 hour |
| Torch | 20 ft | 20 ft | used up, 1 hour |
| Lamp | 15 ft | 30 ft | 1 flask of Oil, 6 hours |
| Hooded Lantern | 30 ft | 30 ft | 1 flask of Oil, 6 hours |
| Bullseye Lantern | 60 ft cone | 60 ft | 1 flask of Oil, 6 hours |
| Lantern of Revealing | 30 ft | 30 ft | 1 flask of Oil, 6 hours |
| Driftglobe (as Light) | 20 ft | 20 ft | none |
| Gem of Brightness | 30 ft | 30 ft | none |
| Flame Tongue (attuned) | 40 ft | 40 ft | none |
| Sun Blade (attuned) | 15 ft | 15 ft | none |
| Moon-Touched Sword | 15 ft | 15 ft | none |
| Mace of Disruption (attuned) | 20 ft | 20 ft | none |

**Spells and scrolls (2024 PHB)**

| Spell | Effect |
|---|---|
| Light, Produce Flame, Continual Flame | bright 20 ft, dim 20 ft more |
| Dancing Lights | dim 10 ft |
| Flame Blade | bright 10 ft, dim 10 ft more |
| Daylight | bright 60 ft, dim 60 ft more |
| Darkvision | Darkvision 150 ft for 8 hours |

- A spell is offered when it is a cantrip, prepared or always available. A Spell Scroll is offered when its name holds the spell's name.
- Light spells put the light on the caster's token. Move it by hand if the spell was cast on something else.
- A spell's light goes out when its duration ends (in game time): Light and Daylight 1 hour, Produce Flame and Flame Blade 10 minutes, Dancing Lights 1 minute. Continual Flame lasts until dispelled. This happens whether Light Upkeep is on or off.
- Not checked: Continual Flame's 50 GP of ruby dust.

**Class features (2024 PHB, levels 1 to 20)**
- The module reads senses, features and spell slots from the sheet, never a level number, so it follows the character as it levels.
- Devil's Sight (Warlock invocation, level 2+): sees normally in Darkness, magical or not, within 120 ft. The token is not prompted, also inside a Darkness spell. If the feature has no effect on the sheet, the report adds Darkvision 120 to it (never on top of a range the sheet already has).
- Witch Sight (Warlock invocation, level 15+): Truesight 30 ft, set up the same way.
- Shadow Arts (Warrior of Shadow Monk, level 3): sees inside the Darkness it casts. The module cannot tell whose Darkness a token stands in, so such a token is not prompted inside any Darkness, and the report says to check.
- Darkvision a class feature adds on top of the species (Umbral Sight, Shadow Arts) is read from the sheet and is never reported as wrong.
- A leveled light spell needs a slot of its level or higher, Pact Magic slots included: Daylight opens at level 5 for full casters and Warlocks.

**Unconscious (SRD 5.2 condition)**
- An Unconscious creature drops whatever it is holding. When a token gets the Unconscious condition while a torch, lamp, lantern, candle or Gem of Brightness this module lit is on it, the light becomes a scene light on the token's square, still lit, and the token's own light goes out.
- A card goes to the GM (and the player when "Send the prompt to the player" is on). Its GM buttons: Give it back (only once the creature is no longer Unconscious and holds no other light) and Put it out.
- Spell light stays on the token: a spell's light is not a held item.
- With Light Upkeep on, a dropped light that uses fuel still burns out on time, and the light on the ground goes out.
- Only lights this module lit are dropped. A light set on the token by hand is left alone.

**Magical Darkness (2024 PHB, Darkness spell)**
- A token inside the 15-foot sphere of a cast Darkness spell is in magical Darkness: dnd5e 6.1.2 draws only the spell's area on the map, and the module reads that area (never changes it). Casting, moving or ending the spell's area checks the scene again. A darkness source the GM placed (a darkness light, for any magical darkness) counts too.
- Darkvision does not see there, and a torch, lamp, lantern or candle does not light it. Blindsight and Truesight still work; so does a magic item's or a spell's light.
- On the card, options that cannot help there are blocked.
- If the Light Cantrip module is on, it runs the Light cantrip and this module only casts it.

**Magic items that grant a sense (2024 DMG)**
- Any item on the sheet with an effect that grants Darkvision, Blindsight, Tremorsense or Truesight is picked up, whatever it is called.
- Known by name: Goggles of Night (Darkvision 60 ft), Belt of Dwarvenkind (60 ft, attunement), Robe of Eyes (Darkvision 120 ft and seeing Invisible creatures within 120 ft, attunement; not Truesight). If one of these has no effect set up, that is reported and can be fixed.
- An item that needs attunement is blocked until the character is attuned to it (2024 DMG: attuning takes a Short Rest).
- A worn Robe of Eyes needs the token's "See Invisibility" detection mode at 120 ft; that is reported and can be fixed.

**Tremorsense is not sight**
- 2024 PHB glossary: Tremorsense pinpoints creatures and moving objects touching the same surface, cannot detect anything in the air, and does not count as a form of sight.
- dnd5e 6.1.0 and Foundry v14 handle it the same way. Darkvision and Truesight set the token's sight range. Tremorsense only adds the "Feel Tremor" detection mode, which outlines creatures touching the ground within range. It reveals no map.
- So a token with only Tremorsense is still prompted for light. The card says what its Tremorsense still does.
- The setup check still makes sure the token has the Feel Tremor detection mode at the sheet's range.
- "Tremorsense counts as able to see" (default off) skips the prompt for such tokens.
- Blindsight is sight by the PHB, so it is not prompted. Note that dnd5e also shows Blindsight as a detection mode (creatures, not the map).

## What counts as set up wrong

| Problem | Fix |
|---|---|
| Species item gives a different Darkvision range than the PHB | sets the species item |
| Sheet shows less Darkvision than the species gives | clears the stored value so the species applies |
| Token vision is switched off | switches it on (token and prototype) |
| Token sees less far than the sheet says | sets the token's sight range |
| Token is missing a detection mode for Blindsight, Tremorsense or Truesight | adds it |
| dnd5e "copy senses to tokens" setting is off | turns it on |
| A known sense item has no effect | adds the effect to the item |
| A Darkvision spell effect gives less than 150 ft | sets it to 150 ft |
| Character has no species | reported only |

The dnd5e 6.1.0 Darkvision spell ships with an effect that gives 120 ft. The 2024 PHB says 150 ft. This module corrects the effect on a character when it finds it.

## DM override
- Button on every prompt card and every report line. Also `api.override(token)`.
- It adds a "DM Vision Override" effect to the actor that raises Darkvision, and switches token vision on. Remove override deletes it and restores the token.
- A linked actor carries the override to all its tokens.

## Settings

| Setting | Default | Choices |
|---|---|---|
| Tokens to check | Player characters plus anything a player owns | PCs only / plus owned / every token |
| Check when a scene goes dark | on | |
| Party summary when a scene is dark | on | |
| Check when a token moves | on | |
| Daylight at or below darkness | 0.25 | 0 to 1 |
| When a character is set up wrong | Fix it and report what changed | fix / report with a Fix button / report only |
| Light sources use fuel and burn out | off | |
| Unconscious creatures drop their light | on | |
| DM override gives | One token: Darkvision out to the range | range / whole scene sight for one token / everyone on the scene |
| DM override range | 60 ft | |
| Tremorsense counts as able to see | off | |
| Send the prompt to the player | on | off = GM only |

## Reporting a problem
- **Report a problem to usedtp Logger: Bug / Not what I expected** buttons at the bottom of every card.
- **Anywhere:** Game Settings > Configure Settings > usedtp Logger > Error / Unclear.
- A report carries the card's options or rows and this browser's last 60 Dark Vision Check steps.
- GM: read reports in Game Settings > Configure Settings > usedtp Logger > Open logs.

## Logs and self-test
- Errors, warnings and actions go to `Data/usedtp-logs/dark-vision-check/` through usedtp Logger.
- On the first load of each new version, usedtp Logger runs a self-test in a hidden pitch-dark scene: a test human cannot see and is offered a torch, the same human at darkness 0 can see with no prompt, the prompt card is posted, the torch lights the token (20 / 40) and the card closes, the torch goes out, an Unconscious human drops a lit torch on its square and gets it back once awake, Goggles of Night give Darkvision 60, the DM override works and clears, a test dwarf has 120 ft with no problems, and a wrong sheet value and switched-off token vision are found and fixed, and the party summary reads the dwarf as seeing and the human as needing light with a torch. Last, it saves the test actors' real data to Data/usedtp-logs/dark-vision-check/fixtures.json for the module's own tests. The GM gets a whispered result.

## API
`game.modules.get("dark-vision-check").api`: `check(scene)`, `evaluate(token)`, `checkToken(token)`, `override(token, { mode, range })`, `clearOverride(token)`, `sceneOverride(on)`, `light(token, option)`, `extinguish(token)`, `fix(token, fix)`, `report(category)`.

## Release
Bump `version` in module.json, add a CHANGELOG entry, push to main. The workflow runs the tests, tags the version and attaches `module.json` and `module.zip`.
