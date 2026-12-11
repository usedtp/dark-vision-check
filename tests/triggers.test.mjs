// Automatic triggers must not schedule a check for a self-test scene.
import { test } from "node:test";
import assert from "node:assert/strict";
import { setup } from "./helpers/env.mjs";

const env = setup();
const scheduled = [];
globalThis.canvas = {};
const realSet = globalThis.setTimeout;
globalThis.setTimeout = () => scheduled.push(1);
const { registerChecks } = await import("../scripts/check.mjs");
registerChecks();
globalThis.setTimeout = realSet;

function fire(folder) {
  scheduled.length = 0;
  const scene = env.scene({ folder });
  const token = env.token({ scene });
  env.message({ flags: { "dark-vision-check": { kind: "prompt", tokenUuid: token.uuid } } });
  const hold = globalThis.setTimeout;
  globalThis.setTimeout = () => scheduled.push(1);
  try {
    canvas.scene = scene;
    Hooks.callAll("canvasReady");
    Hooks.callAll("updateScene", scene, { active: true });
    Hooks.callAll("createToken", token);
    Hooks.callAll("moveToken", token);
    Hooks.callAll("updateToken", token, { light: {} });
    Hooks.callAll("updateActor", token.actor);
    Hooks.callAll("createItem", { parent: token.actor });
    Hooks.callAll("createActiveEffect", { parent: token.actor });
  } finally {
    globalThis.setTimeout = hold;
  }
  return scheduled.length;
}

test("self-test scene: nothing scheduled", () => assert.equal(fire({ name: "usedtp self-test" }), 0));
test("scene with no folder is checked", () => assert.equal(fire(null), 8));
test("scene in another folder is checked", () => assert.equal(fire({ name: "Chapter 1" }), 8));
