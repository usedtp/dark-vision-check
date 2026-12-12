import { test } from "node:test";
import assert from "node:assert/strict";
import { evaluate, expectedDarkvision, lightItemFor, senseItemFor, spellFor, senseChanges, lightData, signature, SPECIES_DARKVISION } from "../scripts/rules.mjs";

const check = test;

const base = (over = {}) => ({
  name: "Test Hero", isCharacter: true,
  species: { id: "sp", name: "Human", identifier: "human", darkvision: null },
  senses: { darkvision: 0, blindsight: 0, tremorsense: 0, truesight: 0 },
  sourceSenses: { darkvision: null, blindsight: null, tremorsense: null, truesight: null },
  attunement: { value: 0, max: 3 }, sync: true,
  token: { sightEnabled: true, sightRange: 0, detection: {} },
  items: [], actorEffects: [],
  env: { dark: true, lit: false, known: true },
  ...over
});
const item = (name, over = {}) => ({ id: name, name, identifier: "", type: "loot", quantity: 1, effects: [], ...over });
const codes = r => r.problems.map(p => p.code);

check("PHB species table", () => {
  assert.deepEqual(SPECIES_DARKVISION, { aasimar: 60, dragonborn: 60, dwarf: 120, elf: 60, gnome: 60, goliath: 0, halfling: 0, human: 0, orc: 120, tiefling: 60 });
});

check("human in the dark with nothing: prompt, no options", () => {
  const r = evaluate(base());
  assert.equal(r.canSee, false);
  assert.equal(r.needsPrompt, true);
  assert.deepEqual(r.options, []);
  assert.deepEqual(codes(r), []);
});

check("same human in light: can see, no prompt", () => {
  const r = evaluate(base({ env: { dark: false, lit: true, known: true } }));
  assert.equal(r.canSee, true);
  assert.equal(r.needsPrompt, false);
});

check("dwarf set up right: sees, no problems", () => {
  const r = evaluate(base({
    species: { id: "sp", name: "Dwarf", identifier: "dwarf", darkvision: 120 },
    senses: { darkvision: 120 }, token: { sightEnabled: true, sightRange: 120, detection: {} }
  }));
  assert.equal(r.canSee, true);
  assert.deepEqual(codes(r), []);
  assert.deepEqual(r.via, [{ sense: "darkvision", range: 120 }]);
});

check("dwarf with a stored 30 on the sheet: found, fix clears it", () => {
  const r = evaluate(base({
    species: { id: "sp", name: "Dwarf", identifier: "dwarf", darkvision: 120 },
    senses: { darkvision: 30 }, sourceSenses: { darkvision: 30 }, token: { sightEnabled: true, sightRange: 30, detection: {} }
  }));
  const p = r.problems.find(x => x.code === "actor-below-species");
  assert.deepEqual(p.fix, { type: "actor-sense-clear", sense: "darkvision" });
  assert.deepEqual(p.data, { species: "Dwarf", has: 30, want: 120 });
});

check("species item with the wrong range: found, fix sets the PHB value", () => {
  const r = evaluate(base({ species: { id: "sp", name: "Orc", identifier: "orc", darkvision: 60 }, senses: { darkvision: 60 }, token: { sightEnabled: true, sightRange: 60, detection: {} } }));
  assert.deepEqual(codes(r), ["species-item-wrong"]);
  assert.deepEqual(r.problems[0].fix, { type: "species-item", itemId: "sp", value: 120 });
});

check("drow lineage raises the expected range to 120", () => {
  const snap = base({ species: { id: "sp", name: "Elf", identifier: "elf", darkvision: 60 }, items: [item("Drow", { type: "feat" })] });
  assert.equal(expectedDarkvision(snap).range, 120);
  assert.equal(expectedDarkvision(base({ species: { name: "Elf", identifier: "elf" } })).range, 60);
  assert.equal(expectedDarkvision(base({ species: { name: "Tortle", identifier: "tortle" } })), null);
});

check("character with no species is reported", () => {
  assert.deepEqual(codes(evaluate(base({ species: null }))), ["no-species"]);
  assert.deepEqual(codes(evaluate(base({ species: null, isCharacter: false }))), []);
});

check("token problems: vision off, range low, sync off, detection missing", () => {
  const r = evaluate(base({
    species: { id: "sp", name: "Dwarf", identifier: "dwarf", darkvision: 120 }, sync: false,
    senses: { darkvision: 120, tremorsense: 60 }, token: { sightEnabled: false, sightRange: 0, detection: {} }
  }));
  assert.deepEqual(codes(r), ["sync-off", "sight-disabled", "token-range-low", "detection-missing"]);
  assert.deepEqual(r.problems[3].fix, { type: "token-detection", mode: "feelTremor", range: 60 });
});

check("tremorsense only: not sight, so prompted; counts only when the setting is on", () => {
  const snap = base({ senses: { tremorsense: 30 }, token: { sightEnabled: true, sightRange: 0, detection: { feelTremor: { enabled: true, range: 30 } } } });
  const off = evaluate(snap);
  assert.equal(off.needsPrompt, true);
  assert.equal(off.tremorOnly, true);
  assert.deepEqual(codes(off), []);
  const on = evaluate(snap, { tremorCounts: true });
  assert.equal(on.canSee, true);
  assert.equal(on.needsPrompt, false);
  const both = evaluate(base({ senses: { darkvision: 60, tremorsense: 30 }, token: { sightEnabled: true, sightRange: 60, detection: { feelTremor: { enabled: true, range: 30 } } } }));
  assert.equal(both.tremorOnly, false);
  assert.equal(both.canSee, true);
});

check("light sources match by name and carry the PHB radii", () => {
  assert.equal(lightItemFor({ name: "Torch" }).key, "torch");
  assert.equal(lightItemFor({ name: "Lantern, Hooded", identifier: "lantern-hooded" }).key, "lantern-hooded");
  assert.equal(lightItemFor({ name: "Bullseye Lantern" }).key, "lantern-bullseye");
  assert.equal(lightItemFor({ name: "Lantern of Revealing" }).key, "lantern-of-revealing");
  assert.equal(lightItemFor({ name: "Lamp" }).bright, 15);
  assert.equal(lightItemFor({ name: "Candle of Invocation" }), null);
  assert.equal(lightItemFor({ name: "Rope" }), null);
  assert.deepEqual(lightData(lightItemFor({ name: "Torch" })), { bright: 20, dim: 40, angle: 360 });
  assert.deepEqual(lightData(lightItemFor({ name: "Lamp" })), { bright: 15, dim: 45, angle: 360 });
  assert.deepEqual(lightData(lightItemFor({ name: "Lantern, Bullseye" })), { bright: 60, dim: 120, angle: 53 });
  assert.deepEqual(lightData(lightItemFor({ name: "Torch" }), 0.3), { bright: 6, dim: 12, angle: 360 });
});

check("torch is offered; with upkeep a lamp needs oil", () => {
  const snap = base({ items: [item("Torch", { identifier: "torch" }), item("Lamp", { identifier: "lamp" })] });
  const free = evaluate(snap);
  assert.deepEqual(free.usable.map(o => o.name), ["Torch", "Lamp"]);
  const paid = evaluate(snap, { upkeep: true });
  assert.deepEqual(paid.options.map(o => [o.name, o.blocked]), [["Torch", null], ["Lamp", "no-oil"]]);
  const withOil = evaluate(base({ items: [item("Lamp"), item("Oil", { identifier: "oil" })] }), { upkeep: true });
  assert.equal(withOil.options[0].blocked, null);
  assert.equal(evaluate(base({ items: [item("Torch", { quantity: 0 })] })).options[0].blocked, "none-left");
});

check("spells and scrolls are offered", () => {
  assert.equal(spellFor({ type: "spell", name: "Light" }).key, "light");
  assert.equal(spellFor({ type: "spell", name: "Dancing Lights" }).key, "dancing-lights");
  assert.equal(spellFor({ type: "spell", name: "Guiding Bolt" }), null);
  assert.equal(spellFor({ type: "consumable", subtype: "scroll", name: "Spell Scroll: Light" }).key, "light");
  assert.equal(spellFor({ type: "consumable", name: "Spell Scroll: Dancing Lights" }).key, "dancing-lights");
  assert.equal(spellFor({ type: "consumable", subtype: "scroll", name: "Spell Scroll: Darkvision" }).range, 150);
  assert.equal(spellFor({ type: "consumable", subtype: "potion", name: "Potion of Light" }), null);
  const r = evaluate(base({ items: [
    item("Light", { type: "spell", castable: true }),
    item("Darkvision", { type: "spell", castable: false }),
    item("Spell Scroll: Daylight", { type: "consumable", subtype: "scroll" })
  ] }));
  assert.deepEqual(r.options.map(o => [o.kind, o.key, o.blocked]), [["cast", "light", null], ["cast", "darkvision", "not-prepared"], ["scroll", "daylight", null]]);
  assert.equal(r.options[2].bright, 60);
});

check("goggles not worn are offered; attunement items respect the cap", () => {
  const eff = { id: "e", name: "Goggles On", disabled: false, suppressed: true, senses: { darkvision: 60 } };
  const goggles = item("Goggles of Night", { type: "equipment", equipped: false, attunement: "", effects: [eff] });
  const r = evaluate(base({ items: [goggles] }));
  assert.deepEqual(r.options[0].steps, { equip: true, attune: false, enable: false });
  assert.equal(r.options[0].blocked, null);
  const belt = item("Belt of Dwarvenkind", { type: "equipment", equipped: true, attunement: "required", attuned: false, effects: [{ ...eff, name: "Belt" }] });
  assert.equal(evaluate(base({ items: [belt] })).options[0].steps.attune, true);
  assert.equal(evaluate(base({ items: [belt], attunement: { value: 3, max: 3 } })).options[0].blocked, "attunement-full");
});

check("a known sense item with no effect is reported with a fix", () => {
  assert.equal(senseItemFor({ name: "Goggles of Night" }).senses.darkvision, 60);
  const r = evaluate(base({ items: [item("Goggles of Night", { type: "equipment" })] }));
  assert.deepEqual(codes(r), ["item-no-effect"]);
  assert.equal(r.problems[0].fix.type, "item-effect");
});

check("a Darkvision spell effect below 150 ft is reported", () => {
  const r = evaluate(base({ senses: { darkvision: 120 }, token: { sightEnabled: true, sightRange: 120, detection: {} }, actorEffects: [{ id: "fx", name: "Darkvision", senses: { darkvision: 120 } }] }));
  assert.deepEqual(codes(r), ["spell-effect-low"]);
  assert.deepEqual(r.problems[0].fix, { type: "effect-value", effectId: "fx", sense: "darkvision", value: 150 });
});

check("DM override effect is seen as an override", () => {
  const r = evaluate(base({ senses: { darkvision: 60 }, token: { sightEnabled: true, sightRange: 60, detection: {} }, actorEffects: [{ id: "o", name: "DM Vision Override", senses: { darkvision: 60 }, override: true }] }));
  assert.equal(r.overridden, true);
  assert.equal(r.canSee, true);
});

check("sense changes read both dnd5e key forms", () => {
  assert.deepEqual(senseChanges({ system: { changes: [{ key: "system.attributes.senses.darkvision", value: 60 }, { key: "system.attributes.senses.ranges.truesight", value: "120" }, { key: "system.abilities.con.value", value: 2 }] } }), { darkvision: 60, truesight: 120 });
  assert.deepEqual(senseChanges({ changes: [{ key: "system.attributes.senses.ranges.tremorsense", value: 30 }] }), { tremorsense: 30 });
  assert.deepEqual(senseChanges({}), {});
});

check("signature changes when the options change", () => {
  const a = evaluate(base());
  const b = evaluate(base({ items: [item("Torch")] }));
  assert.notEqual(signature(a), signature(b));
  assert.equal(signature(a), signature(evaluate(base())));
});


/* ---- 1.3.0: vision rule fixes (DV-3, DV-4, DV-10, DV-11) ---- */

check("magical Darkness: Darkvision does not see, Blindsight and Truesight do", () => {
  const dwarfDark = s => base({ senses: { darkvision: 120, blindsight: 0, tremorsense: 0, truesight: 0, ...s }, env: { dark: true, lit: false, known: true, magicDark: true } });
  const r = evaluate(dwarfDark({}));
  assert.equal(r.magicDark, true);
  assert.equal(r.hasSense, false);
  assert.equal(r.needsPrompt, true);
  assert.equal(evaluate(dwarfDark({ blindsight: 10 })).needsPrompt, false);
  assert.equal(evaluate(dwarfDark({ truesight: 30 })).needsPrompt, false);
});

check("magical Darkness: a torch or Darkvision does not help, a magic light does", () => {
  const items = [
    item("Torch", { identifier: "torch" }),
    item("Driftglobe"),
    item("Darkvision", { type: "spell", castable: true }),
    item("Light", { type: "spell", castable: true })
  ];
  const r = evaluate(base({ items, spellSlot: 2, env: { dark: true, lit: false, known: true, magicDark: true } }));
  assert.deepEqual(r.options.map(o => [o.key, o.blocked]), [["torch", "magic-darkness"], ["driftglobe", null], ["darkvision", "magic-darkness"], ["light", null]]);
});

check("magical Darkness: a lit torch on the token does not light it, a lit spell does", () => {
  const env = { dark: false, lit: true, known: true, magicDark: true };
  assert.equal(evaluate(base({ env, token: { sightEnabled: true, sightRange: 0, detection: {}, lit: { key: "torch" } } })).dark, true);
  const r = evaluate(base({ env, token: { sightEnabled: true, sightRange: 0, detection: {}, lit: { key: "light", spell: "light" } } }));
  assert.equal(r.dark, false);
  assert.equal(r.needsPrompt, false);
});

check("an item that needs attunement is blocked, never attuned from the card", () => {
  const eff = { id: "e", name: "Belt", disabled: false, suppressed: true, senses: { darkvision: 60 } };
  const belt = item("Belt of Dwarvenkind", { type: "equipment", equipped: true, attunement: "required", attuned: false, effects: [eff] });
  assert.equal(evaluate(base({ items: [belt] })).options[0].blocked, "needs-attunement");
  const attuned = { ...belt, attuned: true };
  assert.equal(evaluate(base({ items: [attuned] })).options[0].blocked, null);
});

check("Robe of Eyes gives Darkvision 120 and Truesight 120 (DMG 2024)", () => {
  const robe = senseItemFor({ name: "Robe of Eyes" });
  // DMG 2024: "You have Darkvision and Truesight, both with a range of 120 feet." The 2014 robe had no Truesight.
  assert.deepEqual(robe.senses, { darkvision: 120, truesight: 120 });
  assert.equal(robe.detection, undefined);
});

check("a Robe of Eyes made for the 2014 rules (Darkvision only) is flagged and the fix adds Truesight 120", () => {
  const worn = item("Robe of Eyes", { type: "equipment", equipped: true, attunement: "required", attuned: true,
    effects: [{ id: "e", name: "Robe", disabled: false, senses: { darkvision: 120 } }] });
  const p = evaluate(base({ items: [worn] })).problems.find(x => x.code === "item-effect-short");
  assert.deepEqual(p?.fix, { type: "item-effect", itemId: worn.id, senses: { truesight: 120 }, mode: "upgrade", name: "Robe of Eyes" });
  const full = { ...worn, effects: [{ id: "e", name: "Robe", disabled: false, senses: { darkvision: 120, truesight: 120 } }] };
  assert.equal(evaluate(base({ items: [full] })).problems.some(x => x.fix?.type === "item-effect"), false, "the 2024 robe: nothing to fix");
});

check("light spells carry their duration; leveled spells need a slot", () => {
  assert.equal(spellFor({ type: "spell", name: "Light" }).duration, 3600);
  assert.equal(spellFor({ type: "spell", name: "Produce Flame" }).duration, 600);
  assert.equal(spellFor({ type: "spell", name: "Dancing Lights" }).duration, 60);
  assert.equal(spellFor({ type: "spell", name: "Continual Flame" }).duration, null);
  const spells = [item("Daylight", { type: "spell", castable: true }), item("Light", { type: "spell", castable: true })];
  const blocked = s => evaluate(base({ items: spells, spellSlot: s })).options.map(o => o.blocked);
  assert.deepEqual(blocked(0), ["no-slots", null], "a cantrip needs no slot");
  assert.deepEqual(blocked(2), ["no-slots", null]);
  assert.deepEqual(blocked(3), [null, null]);
});
