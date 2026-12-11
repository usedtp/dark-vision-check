// actions.mjs and the auto-fix path in check.mjs, on the shared test kit (tests/helpers/env.mjs).
import { test } from "node:test";
import assert from "node:assert/strict";
import { setup, logged } from "./helpers/env.mjs";

const env = setup();
const { lightItem, extinguish, setOverride, clearOverride, applyFix, doOption } = await import("../scripts/actions.mjs");
const { checkToken, runToken } = await import("../scripts/check.mjs");
const { findPrompt } = await import("../scripts/cards.mjs");

test("Lighting a torch with upkeep off: light on, nothing used up, no burn timer.", async () => {
  const token = env.token({ items: [{ id: "torch", name: "Torch", system: { quantity: 2, identifier: "torch" } }] });
  const opt = checkToken(token).result.options[0];
  await lightItem(token, opt);
  assert.deepEqual(token.light, { bright: 20, dim: 40, angle: 360 });
  assert.equal(token.actor.items.get("torch").system.quantity, 2);
  assert.equal(token.getFlag("dark-vision-check", "lit").burn, null);
  assert.equal(checkToken(token).result.dark, false, "own light counts as lit");
  await extinguish(token);
  assert.deepEqual(token.light, { bright: 0, dim: 0, angle: 360 });
  assert.equal(token.getFlag("dark-vision-check", "lit"), undefined);
});

test("Upkeep on: a torch is used up and gets a 1 hour timer; a lamp burns a flask of Oil for 6 hours.", async () => {
  env.store.set("dark-vision-check.lightUpkeep", true);
  const token = env.token({ items: [
    { id: "torch", name: "Torch", system: { quantity: 2, identifier: "torch" } },
    { id: "lamp", name: "Lamp", system: { identifier: "lamp" } },
    { id: "oil", name: "Oil", system: { quantity: 1, identifier: "oil" } }
  ] });
  const opts = checkToken(token).result.options;
  await lightItem(token, opts.find(o => o.key === "torch"));
  assert.equal(token.actor.items.get("torch").system.quantity, 1);
  assert.equal(token.getFlag("dark-vision-check", "lit").burn, 3600);
  await extinguish(token);
  await lightItem(token, opts.find(o => o.key === "lamp"));
  assert.equal(token.actor.items.get("oil").system.quantity, 0);
  assert.deepEqual(token.light, { bright: 15, dim: 45, angle: 360 });
  assert.equal(token.getFlag("dark-vision-check", "lit").burn, 21600);
  const blocked = checkToken(token).result.options.find(o => o.key === "lamp");
  assert.equal(blocked.blocked, "no-oil");
  assert.equal(await doOption(token, blocked), null, "a blocked option does nothing");
  env.store.set("dark-vision-check.lightUpkeep", false);
});

test("DM override: an effect that upgrades Darkvision, token vision on; clearing restores the token.", async () => {
  const token = env.token();
  token.sight.enabled = false; token._source.sight.enabled = false;
  assert.equal(await setOverride(token, { mode: "range", range: 60 }), 60);
  const effect = token.actor.effects[0];
  assert.deepEqual(effect.system.changes, [{ key: "system.attributes.senses.ranges.darkvision", value: 60, type: "upgrade", phase: "initial", priority: null }]);
  assert.equal(token.sight.enabled, true);
  assert.equal(token.getFlag("dark-vision-check", "override").prev.enabled, false);
  assert.equal(await clearOverride(token), true);
  assert.equal(token.actor.effects.length, 0);
  assert.equal(token.sight.enabled, false);
});

test("Fixes write the right field.", async () => {
  const token = env.token({ senses: { darkvision: 30 }, source: { darkvision: 30 } });
  await applyFix(token, { type: "actor-sense-clear", sense: "darkvision" });
  assert.equal(token.actor.system.attributes.senses.ranges.darkvision, null);
  await applyFix(token, { type: "token-detection", mode: "feelTremor", range: 60 });
  assert.deepEqual(token.detectionModes.feelTremor, { enabled: true, range: 60 });
  await assert.rejects(() => applyFix(token, { type: "nope" }), /unknown fix/);
});

test("Auto-fix: a token with vision off is fixed, a prompt goes out, and a failing fix reaches the logger.", async () => {
  const token = env.token();
  token.sight.enabled = false;
  const row = await runToken(token);
  assert.equal(token.sight.enabled, true, "vision switched on by auto-fix");
  assert.equal(row.fixed.length, 1);
  assert.ok(findPrompt(token.uuid), "prompt posted for a token that cannot see");
  assert.ok(env.messages.some(m => m.getFlag("dark-vision-check", "kind") === "report"), "report posted after a fix");

  const bad = env.token();
  bad.sight.enabled = false;
  bad.update = async () => { throw new Error("boom"); };
  await runToken(bad);
  const err = logged(env).find(l => l.level === "error" && l.msg === "auto-fix sight-disabled failed");
  assert.ok(err, "the failure reached usedtp Logger");
  assert.equal(err.err.message, "boom");
});

test("Daylight: at darkness 0 a human with nothing can see and is not prompted, whatever Global Illumination says.", async () => {
  const { sceneUnlit } = await import("../scripts/snapshot.mjs");
  const token = env.token();
    token.parent.environment.darknessLevel = 0;
  token.parent.tokenVision = true;
  const r = checkToken(token).result;
  assert.equal(r.dark, false, "darkness 0 is daylight");
  assert.equal(r.canSee, true);
  assert.equal(r.needsPrompt, false);
  await runToken(token);
  assert.equal(findPrompt(token.uuid), null, "no prompt in daylight");
  assert.equal(sceneUnlit(token.parent), true, "daylight scene with Global Illumination off is noted for the GM");
  token.parent.environment.darknessLevel = 0.25;
  assert.equal(checkToken(token).result.dark, false, "at the threshold is still daylight");
  token.parent.environment.darknessLevel = 0.3;
  assert.equal(checkToken(token).result.needsPrompt, true, "above the threshold is dark");
  assert.equal(sceneUnlit(token.parent), false);
});

test("Foundry v14: a moving token's x and y follow the animation. The light test uses where it ends up (_source).", async () => {
  const { environment } = await import("../scripts/snapshot.mjs");
  const token = env.token();
  token.parent.isView = true;
  token.parent.environment.darknessLevel = 1;
  token.x = 100; token.y = 0; token.elevation = 0;           // drawn partway, inside the lit area
  Object.assign(token._source, { x: 500, y: 0, elevation: 0 }); // saved end of the move, in the dark
  token.object = { getCenterPoint: p => ({ x: p.x + 50, y: p.y + 50 }) };
  const tested = [];
  globalThis.canvas = { ready: true, effects: { getDarknessLevel: () => 1, testInsideLight: p => { tested.push(p.x); return p.x < 300; } } };
  const at = environment(token);
  assert.deepEqual(tested, [550], "light tested at the saved position");
  assert.equal(at.inLight, false);
  assert.equal(at.dark, true, "dark at the end of the move");
  delete globalThis.canvas;
});
