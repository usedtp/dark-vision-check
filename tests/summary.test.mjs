// Party vision summary on a dark scene's report: who sees, who needs light, the light the party carries.
import { test } from "node:test";
import assert from "node:assert/strict";
import { setup } from "./helpers/env.mjs";

const env = setup();
const { registerChecks, runScene } = await import("../scripts/check.mjs");
const { partySummary, evaluate } = await import("../scripts/rules.mjs");
const { sceneDark } = await import("../scripts/snapshot.mjs");
registerChecks();

const KEY = "dark-vision-check";
const reports = scene => env.messages.filter(m => m.flags?.[KEY]?.kind === "report" && m.flags[KEY].sceneId === scene.id);
const setting = (key, value) => game.settings.set(KEY, key, value);

/** A token with nothing wrong on it: an NPC (no species to check) whose token already sees its Darkvision range. */
function clean(scene, { darkvision = 0, owners = ["p1"], items = [] } = {}) {
  const token = env.token({ scene, owners, items, senses: { darkvision } });
  token.actor.type = "npc";
  token.sight.range = darkvision;
  token._source.sight.range = darkvision;
  return token;
}

/* ---------------- pure rule ---------------- */

const snap = (over = {}) => ({
  name: "Test Hero", isCharacter: false, species: null,
  senses: { darkvision: 0, blindsight: 0, tremorsense: 0, truesight: 0 },
  sourceSenses: {}, attunement: { value: 0, max: 3 }, sync: true, spellSlot: 0,
  token: { sightEnabled: true, sightRange: 0, detection: {} }, items: [], actorEffects: [],
  env: { dark: true, lit: false, known: true }, ...over
});
const item = (name, over = {}) => ({ id: name, name, identifier: "", type: "loot", quantity: 1, effects: [], ...over });
const entry = (s, lit = null) => ({ name: s.name, result: evaluate(s), items: s.items, lit });

test("partySummary: Darkvision sees, no sense needs light, Tremorsense alone still needs light", () => {
  const s = partySummary([
    entry(snap({ name: "Test Dwarf", senses: { darkvision: 120, blindsight: 0, tremorsense: 0, truesight: 0 }, token: { sightEnabled: true, sightRange: 120, detection: {} } })),
    entry(snap({ name: "Test Human" })),
    entry(snap({ name: "Test Mole", senses: { darkvision: 0, blindsight: 0, tremorsense: 30, truesight: 0 } }))
  ]);
  assert.deepEqual(s.see, [{ name: "Test Dwarf", sense: "darkvision", range: 120 }]);
  assert.deepEqual(s.need.map(n => [n.name, n.tremorOnly]), [["Test Human", false], ["Test Mole", true]]);
});

test("partySummary: torches with their count, light spells and scrolls count; spent torches, unprepared spells and Darkvision do not", () => {
  const s = partySummary([entry(snap({
    spellSlot: 0,
    items: [
      item("Torch", { quantity: 3 }),
      item("Candle", { quantity: 0 }),
      item("Light", { type: "spell", castable: true }),
      item("Daylight", { type: "spell", castable: false }),
      item("Darkvision", { type: "spell", castable: true }),
      item("Spell Scroll: Continual Flame", { type: "consumable", subtype: "scroll" })
    ]
  }))]);
  assert.deepEqual(s.carried.map(c => [c.item, c.kind, c.quantity]), [
    ["Torch", "light-item", 3], ["Light", "cast", 1], ["Spell Scroll: Continual Flame", "scroll", 1]
  ]);
});

test("partySummary: a torch still counts in magical Darkness, and a lit light is listed", () => {
  const s = partySummary([entry(snap({ items: [item("Torch")], env: { dark: true, lit: false, known: true, magicDark: true } }), { key: "torch", name: "Torch" })]);
  assert.deepEqual(s.carried.map(c => c.item), ["Torch"]);
  assert.deepEqual(s.lit, [{ name: "Test Hero", item: "Torch" }]);
});

test("sceneDark: above the daylight setting with Global Illumination off or out of its range", () => {
  assert.equal(sceneDark(env.scene()), true, "darkness 1, no global light");
  assert.equal(sceneDark(env.scene({ environment: { darknessLevel: 0.2, globalLight: { enabled: false } } })), false, "daylight");
  assert.equal(sceneDark(env.scene({ environment: { darknessLevel: 1, globalLight: { enabled: true } } })), false, "global light on");
  assert.equal(sceneDark(env.scene({ environment: { darknessLevel: 1, globalLight: { enabled: true, darkness: { min: 0, max: 0.5 } } } })), true, "global light only up to 0.5");
});

/* ---------------- the report ---------------- */

test("a dark scene opens with a party summary even when nothing is wrong", async () => {
  const scene = env.scene();
  clean(scene, { darkvision: 60 });
  await runScene(scene);
  const [card] = reports(scene);
  assert.ok(card, "report posted");
  assert.match(card.content, /dvc-summary/);
  assert.match(card.content, /summary\.see:<\/b> Test Hero \(DVC\.sense\.darkvision 60\)/);
  assert.doesNotMatch(card.content, /class="dvc-need"/, "nobody needs light");
  await runScene(scene);
  assert.equal(reports(scene).length, 1, "the same scene does not post again with nothing new");
});

test("activating a dark scene posts a fresh summary", async () => {
  const scene = env.scene();
  clean(scene, { darkvision: 60 });
  await runScene(scene);
  const first = reports(scene)[0];
  Hooks.callAll("updateScene", scene, { active: true }, {}, "gm");
  await env.tick(800);
  assert.equal(reports(scene).length, 1, "one report");
  assert.notEqual(reports(scene)[0].id, first.id, "a new one");
});

test("no summary and no report: daylight, no player-owned tokens, scene override on, or the setting off", async () => {
  const day = env.scene({ environment: { darknessLevel: 0, globalLight: { enabled: true } } });
  clean(day, { darkvision: 60 });
  await runScene(day);
  assert.equal(reports(day).length, 0, "daylight");

  const monsters = env.scene();
  clean(monsters, { owners: [], darkvision: 60 });
  await runScene(monsters);
  assert.equal(reports(monsters).length, 0, "no party");

  const off = env.scene();
  clean(off, { darkvision: 60 });
  await setting("darkSummary", false);
  try {
    await runScene(off);
    assert.equal(reports(off).length, 0, "setting off");
  } finally {
    await setting("darkSummary", true);
  }
});

test("a GM check of a dark scene shows the summary above the token table", async () => {
  const scene = env.scene();
  clean(scene, { items: [{ name: "Torch", type: "loot", system: { quantity: 2 } }] });
  await runScene(scene, { manual: true });
  const content = reports(scene)[0].content;
  assert.ok(content.indexOf("dvc-summary") < content.indexOf("<table>"), "summary first");
  assert.match(content, /class="dvc-need"><b>DVC\.summary\.need:<\/b> Test Hero</, "the torch carrier needs light");
  assert.match(content, /summary\.light-items \{&quot;item&quot;:&quot;Torch&quot;,&quot;name&quot;:&quot;Test Hero&quot;,&quot;qty&quot;:2\}/, "two torches");
});

test("the scene override leaves the summary out", async () => {
  const scene = env.scene({ flags: { [KEY]: { sceneOverride: true } } });
  clean(scene);
  await runScene(scene, { manual: true });
  assert.doesNotMatch(reports(scene)[0].content, /dvc-summary/);
});

test("the DM override button shows only on tokens that cannot see in the dark", async () => {
  const scene = env.scene();
  const sees = clean(scene, { darkvision: 60 });
  const blind = clean(scene);
  await runScene(scene, { manual: true });
  const content = reports(scene)[0].content;
  const overrideFor = token => content.includes(`data-dvc="override" data-token="${token.uuid}"`);
  assert.equal(overrideFor(blind), true, "the token that needs light gets the override");
  assert.equal(overrideFor(sees), false, "the Darkvision token gets none");
});
