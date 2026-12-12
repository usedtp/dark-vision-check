// Fixes from the report (applyFix) and the GM overrides, through the kit's documents.
import { test } from "node:test";
import assert from "node:assert/strict";
import { setup } from "./helpers/env.mjs";

const env = setup();
const { applyFix, setOverride, clearOverride, setSceneOverride, sceneOverridden, hasOverride } = await import("../scripts/actions.mjs");
const DV = "system.attributes.senses.ranges.darkvision";

test("species fix writes the 2024 Darkvision range onto the species item", async () => {
  const token = env.token({ items: [{ id: "sp", name: "Dwarf", type: "race", system: { senses: { ranges: { darkvision: 60 } } } }] });
  await applyFix(token, { type: "species-item", itemId: "sp", value: 120 });
  assert.equal(token.actor.items.get("sp").system.senses.ranges.darkvision, 120);
  await assert.rejects(() => applyFix(token, { type: "species-item", itemId: "gone", value: 120 }), /species item not found/);
});

test("item fix gives a sense item a transfer effect that grants its senses", async () => {
  const token = env.token({ items: [{ id: "gog", name: "Goggles of Night" }] });
  await applyFix(token, { type: "item-effect", itemId: "gog", senses: { darkvision: 60 }, mode: "upgrade" });
  const [effect] = token.actor.items.get("gog").effects.contents;
  assert.equal(effect.transfer, true);
  assert.deepEqual(effect.system.changes, [{ key: DV, value: 60, type: "upgrade", phase: "initial", priority: null }]);
  assert.equal(effect.getFlag("dark-vision-check", "created"), true);
  await assert.rejects(() => applyFix(token, { type: "item-effect", itemId: "gone", senses: {} }), /item not found/);
});

test("effect fix changes only the wrong sense's value", async () => {
  const token = env.token();
  const [effect] = await token.actor.createEmbeddedDocuments("ActiveEffect", [{
    name: "Robe of Eyes", system: { changes: [{ key: DV, value: 60 }, { key: "system.attributes.senses.ranges.blindsight", value: 10 }] }
  }]);
  await applyFix(token, { type: "effect-value", effectId: effect.id, sense: "darkvision", value: "120" });
  assert.deepEqual(token.actor.effects.get(effect.id).system.changes.map(c => c.value), [120, 10]);
  await assert.rejects(() => applyFix(token, { type: "effect-value", effectId: "gone" }), /effect not found/);
});

test("sight-on fix also switches vision on in a linked actor's prototype token", async () => {
  const token = env.token();
  await token.actor.update({ prototypeToken: { sight: { enabled: false } } });
  token.sight.enabled = false;
  await applyFix(token, { type: "token-sight-on" });
  assert.equal(token.sight.enabled, true);
  assert.equal(token.actor.prototypeToken.sight.enabled, true);
});

test("sight-range fix sets the range and the Darkvision vision mode", async () => {
  const token = env.token();
  await applyFix(token, { type: "token-sight-range", range: 60 });
  assert.deepEqual([token.sight.range, token.sight.visionMode], [60, "darkvision"]);
});

test("only the GM can override vision", async () => {
  const token = env.token({ owners: ["p1"] });
  env.setUser("p1");
  try {
    await assert.rejects(() => setOverride(token), /only the GM/);
    await assert.rejects(() => clearOverride(token), /only the GM/);
    await assert.rejects(() => setSceneOverride(token.parent, true), /only the GM/);
  } finally {
    env.setUser("gm");
  }
  assert.equal(hasOverride(token), false);
});

test("a second override updates the one effect instead of adding another", async () => {
  const token = env.token();
  await setOverride(token, { mode: "range", range: 30 });
  await setOverride(token, { mode: "range", range: 90 });
  assert.equal(token.actor.effects.size, 1);
  assert.equal(token.actor.effects.contents[0].system.changes[0].value, 90);
  assert.equal(token.getFlag("dark-vision-check", "override").range, 90);
  await clearOverride(token);
});

test("with dnd5e's vision sync off, the override also sets the token's range and Darkvision mode", async () => {
  env.store.set("dnd5e.senseVisionSync", false);
  try {
    const token = env.token();
    await setOverride(token, { mode: "range", range: 60 });
    assert.deepEqual([token.sight.range, token.sight.visionMode], [60, "darkvision"]);
    await clearOverride(token);
    assert.deepEqual([token.sight.range, token.sight.visionMode], [0, "basic"], "cleared back to what it was");
  } finally {
    env.store.set("dnd5e.senseVisionSync", true);
  }
});

test("everyone sees on this scene: a full-scene override on every token in scope, and off again", async () => {
  const scene = env.scene();
  const a = env.token({ scene }), b = env.token({ scene });
  env.onCanvas(a);   // full range comes from the scene's size: 4000 x 3000 px at 100 px = 5 ft is 250 ft corner to corner
  try {
    assert.equal(await setSceneOverride(scene, true), true);
    assert.equal(sceneOverridden(scene), true);
    for (const t of [a, b]) assert.deepEqual(t.getFlag("dark-vision-check", "override").range, 250);
    await setSceneOverride(scene, false);
    assert.equal(sceneOverridden(scene), false);
    assert.deepEqual([hasOverride(a), hasOverride(b)], [false, false]);
  } finally {
    env.offCanvas();
  }
});

test("off the canvas a full override reaches 1000 ft", async () => {
  const token = env.token();
  assert.equal(await setOverride(token, { mode: "full" }), 1000);
  await clearOverride(token);
});
