import assert from "node:assert/strict";

// Automatic triggers must not schedule a check for a self-test scene.
const hooks = {};
const scheduled = [];
const fakeLogger = { debug() {}, info() {}, warn() {}, error() {}, async guard(label, fn) { return fn(); } };
globalThis.game = {
  modules: { get: id => (id === "usedtp-logger" ? { api: { register: () => fakeLogger } } : null) },
  settings: { get: () => true },
  user: { isGM: true, id: "gm" }, users: { activeGM: { id: "gm" } },
  messages: { find: () => ({}) }
};
globalThis.Hooks = { on: (name, fn) => { hooks[name] = fn; } };
globalThis.canvas = {};
globalThis.setTimeout = () => scheduled.push(1);
globalThis.clearTimeout = () => {};

const { registerChecks } = await import("../scripts/check.mjs");
registerChecks();

function fire(folder) {
  scheduled.length = 0;
  const scene = { id: "s", folder };
  const token = { uuid: "Scene.s.Token.t", parent: scene };
  const actor = { documentName: "Actor", getActiveTokens: () => [token] };
  canvas.scene = scene;
  hooks.canvasReady();
  hooks.updateScene(scene, { active: true });
  hooks.createToken(token);
  hooks.moveToken(token);
  hooks.updateToken(token, { light: {} });
  hooks.updateActor(actor);
  hooks.createItem({ parent: actor });
  hooks.createActiveEffect({ parent: actor });
  return scheduled.length;
}

assert.equal(fire({ name: "usedtp self-test" }), 0, "self-test scene: nothing scheduled");
assert.equal(fire(null), 8, "scene with no folder is checked");
assert.equal(fire({ name: "Chapter 1" }), 8, "scene in another folder is checked");
console.log("triggers: 3 checks passed");
