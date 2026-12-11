// Review lows: prompt index and quiet hot hooks (DV-6), auto-fix order and setting-sync (DV-7), environment and scope (DV-12).
import { test } from "node:test";
import assert from "node:assert/strict";
import { setup } from "./helpers/env.mjs";

const env = setup();
const { registerChecks, runScene, cardHandlers } = await import("../scripts/check.mjs");
const { findPrompt, anyPrompt } = await import("../scripts/cards.mjs");
const { environment, inScope } = await import("../scripts/snapshot.mjs");
registerChecks();

const reports = scene => env.messages.filter(m => m.flags?.["dark-vision-check"]?.kind === "report" && m.flags["dark-vision-check"].sceneId === scene.id);
const KEY = "dark-vision-check";

/** How many checks fn schedules (setTimeout is faked by setup; this only counts the calls). */
function countTimers(t, fn) {
  const timer = t.mock.method(globalThis, "setTimeout");
  try { fn(); } finally { timer.mock.restore(); }
  return timer.mock.callCount();
}

test("with no prompt open, token, actor, item and effect updates do nothing (DV-6)", async t => {
  for (const m of env.messages.contents) await m.delete();
  const token = env.token();
  assert.equal(anyPrompt(), false);
  const n = countTimers(t, () => {
    Hooks.callAll("updateToken", token, { light: {} });
    Hooks.callAll("updateActor", token.actor);
    Hooks.callAll("updateItem", { parent: token.actor });
    Hooks.callAll("updateActiveEffect", { parent: token.actor });
  });
  assert.equal(n, 0);
});

test("the prompt index follows cards made and deleted anywhere, and ignores player cards (DV-6)", async t => {
  const token = env.token();
  env.onCanvas(token);   // Foundry's getActiveTokens finds tokens on the viewed scene only
  const forged = await env.card({ flags: { [KEY]: { kind: "prompt", tokenUuid: token.uuid } } }, "p1");
  assert.equal(findPrompt(token.uuid), null, "a player's card is not a prompt");
  const real = await env.card({ flags: { [KEY]: { kind: "prompt", tokenUuid: token.uuid } } });
  assert.equal(findPrompt(token.uuid), real);
  assert.equal(countTimers(t, () => Hooks.callAll("updateActor", token.actor)), 1, "hot hook runs while a prompt is open");
  await real.delete();
  assert.equal(findPrompt(token.uuid), null);
  await forged.delete();
  env.offCanvas();
});

test("auto mode never turns on dnd5e's vision sync by itself; the report offers it as a button (DV-7)", async () => {
  env.store.set("dnd5e.senseVisionSync", false);
  const scene = env.scene();
  const token = env.token({ scene, senses: { darkvision: 60 }, owners: ["p1"] });
  token.sight.range = 60;
  token.detectionModes = {};
  await runScene(scene, { manual: true });
  assert.equal(env.store.get("dnd5e.senseVisionSync"), false, "world setting left alone");
  const [report] = reports(scene);
  assert.match(report.content, /data-dvc="fix"/, "Fix button for the setting");
  env.store.set("dnd5e.senseVisionSync", true);
});

test("Fix all sets a world setting once, however many tokens need it (DV-7)", async () => {
  env.store.set("dark-vision-check.fixMode", "button");
  env.store.set("dnd5e.senseVisionSync", false);
  const scene = env.scene();
  const a = env.token({ scene, senses: { darkvision: 60 }, owners: ["p1"] });
  const b = env.token({ scene, senses: { darkvision: 60 }, owners: ["p1"] });
  const set = game.settings.set;
  let syncWrites = 0;
  game.settings.set = async (ns, k, v) => { if (ns === "dnd5e" && k === "senseVisionSync") syncWrites++; return set.call(game.settings, ns, k, v); };
  try {
    await cardHandlers.fixAll(scene, [a.uuid, b.uuid]);
  } finally {
    game.settings.set = set;
  }
  assert.equal(syncWrites, 1);
  env.store.set("dark-vision-check.fixMode", "auto");
});

test("auto-fix fixes one token at a time (DV-7)", async () => {
  const scene = env.scene();
  const tokens = [env.token({ scene, owners: ["p1"] }), env.token({ scene, owners: ["p1"] })];
  let busy = 0, most = 0;
  for (const t of tokens) {
    t.sight.enabled = false;
    const update = t.update;
    t.update = async c => { busy++; most = Math.max(most, busy); await new Promise(r => setImmediate(r)); busy--; return update.call(t, c); };
  }
  await runScene(scene);
  assert.equal(tokens.every(t => t.sight.enabled), true, "both fixed");
  assert.equal(most, 1, "never two at once");
});

test("a scene's report is posted once per change, and again when the GM asks", async () => {
  const scene = env.scene();
  env.token({ scene, owners: ["p1"] });
  await runScene(scene);
  await runScene(scene);
  assert.equal(reports(scene).length, 1, "same result, no new report");
  const first = reports(scene)[0];
  await runScene(scene, { manual: true });
  assert.notEqual(reports(scene)[0], first, "manual check posts a fresh report");
  assert.equal(reports(scene).length, 1, "old report replaced");
});

test("environment(): off the canvas it uses the scene's darkness and says the spot is unknown", () => {
  const t = env.token({ scene: env.scene({ environment: { darknessLevel: 0.8, globalLight: { enabled: false } } }) });
  const e = environment(t);
  assert.equal(e.known, false);
  assert.equal(e.darkness, 0.8);
  assert.equal(e.dark, true);
  assert.equal(e.inLight, null);
});

test("environment(): daylight, global light in its range, and the token's own light each count as lit", () => {
  const day = env.token({ scene: env.scene({ environment: { darknessLevel: 0.1, globalLight: { enabled: false } } }) });
  assert.equal(environment(day).daylight, true);
  const gl = env.token({ scene: env.scene({ environment: { darknessLevel: 0.6, globalLight: { enabled: true, darkness: { min: 0, max: 0.7 } } } }) });
  assert.equal(environment(gl).globalLit, true);
  const glOut = env.token({ scene: env.scene({ environment: { darknessLevel: 0.9, globalLight: { enabled: true, darkness: { min: 0, max: 0.7 } } } }) });
  assert.equal(environment(glOut).dark, true, "global light out of its darkness range");
  const own = env.token();
  own.light.dim = 20;
  assert.equal(environment(own).ownLight, true);
  assert.equal(environment(own).dark, false);
});

test("environment(): on the canvas the light test decides, and magical darkness is seen", () => {
  const lit = env.token();
  env.onCanvas(lit, { light: true });
  assert.deepEqual([environment(lit).known, environment(lit).dark], [true, false]);
  const black = env.token();
  env.onCanvas(black, { darkness: true });
  assert.equal(environment(black).magicDark, true);
  });

test("inScope(): all, owned and pc", () => {
  const pc = env.token({ owners: ["p1"] });
  const npc = env.token();
  const pet = env.token({ owners: ["p1"] });
  pet.actor.type = "npc";
  assert.deepEqual([inScope(pc, "all"), inScope(npc, "all")], [true, true]);
  assert.deepEqual([inScope(pc, "owned"), inScope(npc, "owned"), inScope(pet, "owned")], [true, false, true]);
  assert.deepEqual([inScope(pc, "pc"), inScope(pet, "pc")], [true, false]);
  assert.equal(inScope({ actor: null }), false);
});
