// Levels 1, 5, 11 and 20 (PHB 2024). The module reads features and slots from the sheet, never a level number, so
// each test builds the sheet a character of that level has and checks the verdict.
import { test } from "node:test";
import assert from "node:assert/strict";
import { evaluate, partySummary } from "../scripts/rules.mjs";

const LEVELS = [1, 5, 11, 20];
const ZERO = { darkvision: 0, blindsight: 0, tremorsense: 0, truesight: 0 };
const snap = (over = {}) => ({
  name: "Test Hero", isCharacter: true,
  species: { id: "sp", name: "Human", identifier: "human", darkvision: null },
  senses: { ...ZERO }, sourceSenses: { darkvision: null, blindsight: null, tremorsense: null, truesight: null },
  attunement: { value: 0, max: 3 }, sync: true, spellSlot: 0,
  token: { sightEnabled: true, sightRange: 0, detection: {} }, items: [], actorEffects: [],
  env: { dark: true, lit: false, known: true }, ...over
});
const feat = (name, senses = null) => ({ id: name, name, identifier: "", type: "feat", quantity: 1,
  effects: senses ? [{ id: "e", name, disabled: false, suppressed: false, senses }] : [] });
const spell = name => ({ id: name, name, identifier: "", type: "spell", quantity: 1, castable: true, effects: [] });
const magicDark = { dark: true, lit: false, known: true, magicDark: true };
const codes = r => r.problems.map(p => p.code);
const via = r => r.via.map(v => v.sense);

// PHB 2024 class tables: highest slot level of a full caster (Wizard) and Pact Magic slot level (Warlock).
const FULL_SLOT = { 1: 1, 5: 3, 11: 6, 20: 9 };
const PACT_SLOT = { 1: 1, 5: 3, 11: 5, 20: 5 };

for (const level of LEVELS) {
  test(`level ${level}: Daylight (spell level 3) is castable only with a 3rd-level slot, for a Wizard and a Warlock`, () => {
    for (const slots of [FULL_SLOT, PACT_SLOT]) {
      const r = evaluate(snap({ items: [spell("Daylight")], spellSlot: slots[level] }));
      const opt = r.options.find(o => o.key === "daylight");
      assert.equal(opt.blocked, level >= 5 ? null : "no-slots", `slot ${slots[level]}`);
    }
  });

  test(`level ${level}: Warlock Devil's Sight (invocation from level 2) sees in plain and magical Darkness`, () => {
    const items = level >= 2 ? [feat("Eldritch Invocation: Devil's Sight", { darkvision: 120 })] : [];
    const senses = { ...ZERO, darkvision: level >= 2 ? 120 : 0 };
    const token = { sightEnabled: true, sightRange: senses.darkvision, detection: {} };
    const plain = evaluate(snap({ items, senses, token }));
    const magic = evaluate(snap({ items, senses, token, env: magicDark }));
    assert.equal(plain.needsPrompt, level < 2, "plain Darkness");
    assert.equal(magic.needsPrompt, level < 2, "magical Darkness");
    if (level >= 2) assert.deepEqual(via(magic), ["devilsSight"], "Darkvision alone is blocked, Devil's Sight is not");
    assert.deepEqual(codes(plain), [], "nothing to fix");
  });

  test(`level ${level}: Witch Sight (invocation from level 15) gives Truesight 30, which sees in magical Darkness`, () => {
    const has = level >= 15;
    const senses = { ...ZERO, truesight: has ? 30 : 0 };
    const r = evaluate(snap({ items: has ? [feat("Witch Sight", { truesight: 30 })] : [], senses,
      token: { sightEnabled: true, sightRange: senses.truesight, detection: has ? { seeAll: { enabled: true, range: 30 } } : {} }, env: magicDark }));
    assert.equal(r.needsPrompt, !has);
  });

  test(`level ${level}: Warrior of Shadow Shadow Arts (level 3) sees inside magical Darkness, with a note`, () => {
    const has = level >= 3;
    const senses = { ...ZERO, darkvision: has ? 60 : 0 };
    const r = evaluate(snap({ items: has ? [feat("Shadow Arts", { darkvision: 60 })] : [], senses,
      token: { sightEnabled: true, sightRange: senses.darkvision, detection: {} }, env: magicDark }));
    assert.equal(r.needsPrompt, !has);
    assert.equal(!!r.shadowArts, has);
  });

  test(`level ${level}: a class feature that adds Darkvision past the species range is not a problem`, () => {
    // Elf Darkvision 60, plus 60 from Umbral Sight or Shadow Arts from level 3: the derived range is 120.
    const range = level >= 3 ? 120 : 60;
    const r = evaluate(snap({ species: { id: "sp", name: "Elf", identifier: "elf", darkvision: 60 },
      senses: { ...ZERO, darkvision: range }, token: { sightEnabled: true, sightRange: range, detection: {} } }));
    assert.deepEqual(codes(r), []);
    assert.deepEqual(r.via, [{ sense: "darkvision", range }]);
  });
}

test("Devil's Sight with no effect on the feat: sees by the rules, and the missing Darkvision 120 is a fixable problem", () => {
  const r = evaluate(snap({ items: [feat("Devil's Sight")] }));
  assert.equal(r.needsPrompt, false);
  const p = r.problems.find(x => x.code === "item-no-effect");
  assert.deepEqual(p.fix.senses, { darkvision: 120 });
  assert.equal(p.fix.mode, "upgrade", "never adds 120 on top of a Darkvision the sheet already has");
});

test("the party summary names Devil's Sight as the sense", () => {
  const s = snap({ items: [feat("Devil's Sight")], env: magicDark });
  const sum = partySummary([{ name: "Test Warlock", result: evaluate(s), items: s.items }]);
  assert.deepEqual(sum.see, [{ name: "Test Warlock", sense: "devilsSight", range: 120 }]);
});
