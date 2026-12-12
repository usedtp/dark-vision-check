// GM card buttons (check.mjs cardHandlers), the public api (api.mjs) and start-up (main.mjs).
import { test } from "node:test";
import assert from "node:assert/strict";
import { setup, logged } from "./helpers/env.mjs";

const env = setup();
env.store.set("dark-vision-check.fixMode", "button");   // reports list problems; nothing is fixed on its own
const { cardHandlers } = await import("../scripts/check.mjs");
const { hasOverride, sceneOverridden } = await import("../scripts/actions.mjs");
await import("../scripts/main.mjs");
Hooks.callAll("init");
const api = game.modules.get("dark-vision-check").api;

const reports = scene => env.messages.filter(m => m.getFlag("dark-vision-check", "kind") === "report" && m.getFlag("dark-vision-check", "sceneId") === scene.id);

test("Override and Remove override buttons set and clear the token's override, then post a fresh report", async () => {
  const token = env.token();
  await cardHandlers.override(token);
  assert.equal(hasOverride(token), true);
  assert.equal(reports(token.parent).length, 1);
  await cardHandlers.clearOverride(token);
  assert.equal(hasOverride(token), false);
});

test("Override in scene mode overrides the whole scene", async () => {
  env.store.set("dark-vision-check.overrideMode", "scene");
  try {
    const token = env.token();
    await cardHandlers.override(token);
    assert.equal(sceneOverridden(token.parent), true);
  } finally {
    env.store.set("dark-vision-check.overrideMode", "range");
  }
});

test("Everyone sees on this scene toggles the scene override", async () => {
  const token = env.token();
  await cardHandlers.sceneOverride(token.parent);
  assert.equal(sceneOverridden(token.parent), true);
  await cardHandlers.sceneOverride(token.parent);
  assert.equal(sceneOverridden(token.parent), false);
});

test("Global Illumination button turns it on for the report's scene", async () => {
  const token = env.token();
  await cardHandlers.fixScene(token.parent);
  assert.equal(token.parent.environment.globalLight.enabled, true);
});

test("Check again finds the scene from the token, or from the card when the token is gone", async () => {
  const token = env.token();
  await cardHandlers.recheck(token);
  assert.equal(reports(token.parent).length, 1);
  const card = await env.card({ flags: { "dark-vision-check": { kind: "note", sceneId: token.parent.id } } });
  await cardHandlers.recheck(null, card);
  assert.equal(reports(token.parent).length, 1, "the old report is replaced, not added to");
});

test("GM buttons on a card for a scene or token that is gone say the card is out of date", async () => {
  for (const name of ["override", "clearOverride", "sceneOverride", "fixScene", "fixAll"]) {
    await assert.rejects(() => cardHandlers[name](null), /out of date/, name);
  }
  await assert.rejects(() => cardHandlers.fix(env.token(), "no-such-problem:"), /out of date/);
  await assert.rejects(() => cardHandlers.option(null, {}), /out of date/);
});

test("a player pressing an option on someone else's token is told it is not theirs", async () => {
  const token = env.token({ items: [{ id: "torch", name: "Torch", system: { identifier: "torch" } }] });
  env.setUser("p1");
  try {
    await cardHandlers.option(token, { kind: "light-item", itemId: "torch" });
  } finally {
    env.setUser("gm");
  }
  assert.equal(token.light.bright, 0, "nothing lit");
  assert.ok(env.notes.some(n => n.type === "warning" && /notOwner/.test(n.message)));
});

test("Fix all logs a fix that fails and carries on with the rest", async () => {
  const token = env.token({ senses: { darkvision: 30 }, source: { darkvision: 30 } });
  token.sight.enabled = false;
  const update = token.update;
  let calls = 0;
  token.update = function (...args) {   // the first fix (sight on) fails, the second (sight range) must still run
    if (calls++ === 0) return Promise.reject(new Error("boom"));
    return update.apply(this, args);
  };
  try {
    await cardHandlers.fixAll(token.parent, [token.uuid]);
  } finally {
    token.update = update;
  }
  assert.ok(logged(env).some(l => l.level === "error" && l.msg === "fix sight-disabled failed"), "failure logged");
  assert.equal(token.sight.range, 30, "the range fix still ran");
});

test("start-up: ready registers the live self-test with usedtp Logger", () => {
  Hooks.callAll("ready");
  const reg = env.selfTests.find(s => s.moduleId === "dark-vision-check");
  assert.ok(reg, "self-test registered");
  assert.equal(reg.options.title, "Dark Vision Check");
});

test("start-up: the GM gets a scene check button in Token controls, a player does not", async () => {
  const gmControls = { tokens: { tools: {} } };
  Hooks.callAll("getSceneControlButtons", gmControls);
  assert.ok(gmControls.tokens.tools.dvcCheck, "GM button added");
  env.setUser("p1");
  const playerControls = { tokens: { tools: {} } };
  try { Hooks.callAll("getSceneControlButtons", playerControls); } finally { env.setUser("gm"); }
  assert.equal(playerControls.tokens.tools.dvcCheck, undefined);

  const token = env.token();
  env.onCanvas(token);
  try {
    await gmControls.tokens.tools.dvcCheck.onChange();
    assert.equal(reports(token.parent).length, 1, "the button checks the viewed scene");
  } finally {
    env.offCanvas();
  }
});

test("api: sceneOverride toggles the viewed scene, report opens the logger's report dialog", async () => {
  const token = env.token();
  env.onCanvas(token);
  try {
    await api.sceneOverride();
    assert.equal(sceneOverridden(token.parent), true);
    await api.sceneOverride();
    assert.equal(sceneOverridden(token.parent), false);
    api.report("unclear");
    const rep = logged(env).at(-1);
    assert.deepEqual([rep.level, rep.msg, rep.data.scene], ["report", "unclear", "Test Scene"]);
  } finally {
    env.offCanvas();
  }
});
