// PHB Unconscious: "you drop whatever you're holding." A held light the module lit falls lit on the creature's square.
import { test } from "node:test";
import assert from "node:assert/strict";
import { setup } from "./helpers/env.mjs";

const env = setup();
const { registerChecks, checkToken, runToken } = await import("../scripts/check.mjs");
const { lightItem } = await import("../scripts/actions.mjs");
const { findPrompt } = await import("../scripts/cards.mjs");
const { dropsWhenUnconscious } = await import("../scripts/rules.mjs");
registerChecks();

const KEY = "dark-vision-check";
const torch = () => ({ id: "torch1", name: "Torch", type: "loot", system: { identifier: "torch", quantity: 2 } });
const dropped = scene => scene.lights.filter(l => l.flags?.[KEY]?.dropped);
const cards = token => env.messages.filter(m => m.flags?.[KEY]?.kind === "dropped" && m.flags[KEY].tokenUuid === token.uuid);
const setting = (key, value) => game.settings.set(KEY, key, value);

/** A player's token on the viewed scene, holding a lit torch. */
async function litTorch({ items = [torch()] } = {}) {
  const token = env.token({ items, owners: ["p1"] });
  env.onCanvas(token);
  const opt = checkToken(token).result.options.find(o => o.kind === "light-item");
  await lightItem(token, opt);
  await env.settle();
  return token;
}

const knockOut = async (token, over = {}) => {
  const [effect] = await token.actor.createEmbeddedDocuments("ActiveEffect", [{ name: "Unconscious", statuses: ["unconscious"], disabled: false, ...over }]);
  await env.settle();
  return effect;
};

/** Render a card as Foundry does and return its buttons by action, each with a click(). */
function render(message) {
  const buttons = [...message.content.matchAll(/<button[^>]*data-dvc="([^"]+)" data-token="([^"]*)" data-idx="([^"]*)"/g)]
    .map(([, dvc, token, idx]) => {
      const el = { dataset: { dvc, token: token.replace(/&amp;/g, "&"), idx }, listeners: [], addEventListener: (ev, fn) => el.listeners.push(fn) };
      el.click = async () => { for (const fn of el.listeners) fn({ preventDefault() {} }); await env.settle(); };
      return el;
    });
  Hooks.callAll("renderChatMessageHTML", message, { querySelectorAll: sel => (sel === "[data-dvc]" ? buttons : []) });
  return { get: action => buttons.find(b => b.dataset.dvc === action) };
}

test("dropsWhenUnconscious: held lights fall; spells, the Driftglobe and glowing weapons do not", () => {
  for (const key of ["torch", "candle", "lamp", "lantern-hooded", "lantern-bullseye", "lantern-of-revealing", "gem-of-brightness"]) {
    assert.equal(dropsWhenUnconscious({ key, name: key }), true, key);
  }
  for (const key of ["driftglobe", "flame-tongue", "sun-blade", "moon-touched", "mace-of-disruption"]) {
    assert.equal(dropsWhenUnconscious({ key, name: key }), false, key);
  }
  assert.equal(dropsWhenUnconscious({ key: "light", name: "Light", spell: "light" }), false, "a spell's light");
  assert.equal(dropsWhenUnconscious(null), false, "nothing lit");
});

test("a creature that falls Unconscious drops its lit torch on its square, still lit", async () => {
  const token = await litTorch();
  assert.equal(token.light.bright, 20, "torch lit first");
  await knockOut(token);
  const [light] = dropped(token.parent);
  assert.ok(light, "a scene light was made");
  assert.deepEqual([light.x, light.y], [50, 50], "at the token's centre");
  assert.deepEqual([light.config.bright, light.config.dim], [20, 40], "same radius as the torch");
  assert.equal(light.flags[KEY].dropped.key, "torch");
  assert.equal(token.light.bright, 0, "the token sheds no light");
  assert.equal(token.getFlag(KEY, "lit"), undefined, "the token no longer holds it");
  const [card] = cards(token);
  assert.ok(card, "card posted");
  assert.deepEqual([...card.whisper].sort(), ["gm", "p1"], "to the GM and the owner");
});

test("a disabled Unconscious effect drops nothing until it is switched on", async () => {
  const token = await litTorch();
  const effect = await knockOut(token, { disabled: true });
  assert.equal(dropped(token.parent).length, 0, "nothing while disabled");
  await effect.update({ disabled: false });
  await env.settle();
  assert.equal(dropped(token.parent).length, 1, "dropped once on");
});

test("nothing drops for another condition, or with the setting off", async () => {
  const token = await litTorch();
  await knockOut(token, { name: "Prone", statuses: ["prone"] });
  assert.equal(dropped(token.parent).length, 0, "prone");
  await setting("dropLights", false);
  try {
    await knockOut(token);
    assert.equal(dropped(token.parent).length, 0, "setting off");
    assert.equal(token.light.bright, 20, "still lit in hand");
  } finally {
    await setting("dropLights", true);
  }
});

test("Give it back: refused while Unconscious, then the light returns to the hand and the card settles", async () => {
  const token = await litTorch();
  const effect = await knockOut(token);
  const card = cards(token)[0];
  await render(card).get("pickup").click();
  assert.equal(dropped(token.parent).length, 1, "still on the ground");
  assert.ok(env.notes.some(n => n.message.includes("drop.refused.unconscious")), "GM told why");

  await effect.delete();
  await env.settle();
  await render(card).get("pickup").click();
  assert.equal(dropped(token.parent).length, 0, "picked up");
  assert.deepEqual([token.light.bright, token.light.dim], [20, 40], "lit in hand again");
  assert.equal(token.getFlag(KEY, "lit").key, "torch", "held as the torch");
  const settled = env.messages.get(card.id);
  assert.equal(settled.flags[KEY].kind, "dropped-done");
  assert.doesNotMatch(settled.content, /<button/, "no buttons left");
});

test("Put it out removes only a light this module dropped", async () => {
  const token = await litTorch();
  await knockOut(token);
  const card = cards(token)[0];
  await render(card).get("putout").click();
  assert.equal(dropped(token.parent).length, 0, "put out");
  assert.equal(token.light.bright, 0, "not back in hand");

  const [other] = await token.parent.createEmbeddedDocuments("AmbientLight", [{ x: 0, y: 0, config: { bright: 10, dim: 20 } }]);
  const { cardHandlers } = await import("../scripts/check.mjs");
  await cardHandlers.putOut(other);
  assert.ok(token.parent.lights.get(other.id), "the GM's own light stays");
});

test("a player cannot give back or put out a dropped light", async () => {
  const token = await litTorch();
  await knockOut(token);
  const { cardHandlers } = await import("../scripts/check.mjs");
  const [light] = dropped(token.parent);
  env.setUser("p1");
  try {
    await cardHandlers.putOut(light);
    await cardHandlers.giveBack(light);
  } finally {
    env.setUser("gm");
  }
  assert.equal(dropped(token.parent).length, 1, "still on the ground");
});

test("with Light Upkeep on, a dropped torch burns out on the ground", async () => {
  await setting("lightUpkeep", true);
  try {
    const token = await litTorch();
    await knockOut(token);
    const [light] = dropped(token.parent);
    assert.equal(light.flags[KEY].dropped.burn, 3600, "an hour of light");
    game.time.worldTime += 3600;
    Hooks.callAll("updateWorldTime", game.time.worldTime, 3600);
    await env.settle();
    assert.equal(dropped(token.parent).length, 0, "burned out");
    assert.ok(env.messages.some(m => m.content.includes("drop.burnedOut")), "a note says so");
  } finally {
    await setting("lightUpkeep", false);
  }
});

test("an Unconscious creature in the dark gets no prompt to light something", async () => {
  const token = env.token({ items: [torch()], owners: ["p1"] });
  env.onCanvas(token);
  await knockOut(token);
  await runToken(token, { manual: true });
  assert.equal(findPrompt(token.uuid), null);
});
