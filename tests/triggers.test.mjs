// Automatic triggers must not schedule a check for a self-test scene.
import { test } from "node:test";
import assert from "node:assert/strict";
import { setup } from "./helpers/env.mjs";

const env = setup();
const { registerChecks } = await import("../scripts/check.mjs");
registerChecks();

/** How many checks the triggers schedule for a token on a scene in this folder (setTimeout is faked by setup). */
async function fire(t, folder) {
  const scene = env.scene({ folder });
  const token = env.token({ scene });
  env.onCanvas(token);
  await env.card({ flags: { "dark-vision-check": { kind: "prompt", tokenUuid: token.uuid } } });
  const timer = t.mock.method(globalThis, "setTimeout");
  Hooks.callAll("canvasReady");
  Hooks.callAll("updateScene", scene, { active: true });
  Hooks.callAll("createToken", token);
  Hooks.callAll("moveToken", token);
  Hooks.callAll("updateToken", token, { light: {} });
  Hooks.callAll("updateActor", token.actor);
  Hooks.callAll("createItem", { parent: token.actor });
  Hooks.callAll("createActiveEffect", { parent: token.actor });
  return timer.mock.callCount();
}

test("self-test scene: nothing scheduled", async t => assert.equal(await fire(t, { name: "usedtp self-test" }), 0));
test("scene with no folder is checked", async t => assert.equal(await fire(t, null), 8));
test("scene in another folder is checked", async t => assert.equal(await fire(t, { name: "Chapter 1" }), 8));
