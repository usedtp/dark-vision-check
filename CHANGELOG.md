# Changelog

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
