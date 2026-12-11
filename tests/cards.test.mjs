// Card buttons (DV-1): only GM-made cards are wired, cards carry ids only, and each button works from a fresh check.
import { test } from "node:test";
import assert from "node:assert/strict";
import { setup, logged } from "./helpers/env.mjs";

const env = setup();
const { registerChecks, checkToken } = await import("../scripts/check.mjs");
const { postPrompt, postReport, optionRef } = await import("../scripts/cards.mjs");
registerChecks();
const gm = game.users.get("gm"), player = game.users.get("p1");

/** Render a card the way Foundry does and return its buttons by action, each with a click(). */
function render(message) {
  const buttons = [...message.content.matchAll(/<button[^>]*data-dvc="([^"]+)" data-token="([^"]*)" data-idx="([^"]*)"/g)]
    .map(([, dvc, token, idx]) => {
      const el = { dataset: { dvc, token: token.replace(/&amp;/g, "&"), idx }, listeners: [], addEventListener: (ev, fn) => el.listeners.push(fn) };
      el.click = async () => { for (const fn of el.listeners) fn({ preventDefault() {} }); await env.settle(); };
      return el;
    });
  Hooks.callAll("renderChatMessageHTML", message, { querySelectorAll: sel => (sel === "[data-dvc]" ? buttons : []) });
  return { buttons, get: (action, idx) => buttons.find(b => b.dataset.dvc === action && (idx === undefined || b.dataset.idx === String(idx))) };
}

const goggles = () => ({
  id: "gog", name: "Goggles of Night", system: { identifier: "goggles-of-night", equipped: false },
  effects: [{ _id: "fx", name: "Goggles", disabled: true, isSuppressed: false, system: { changes: [{ key: "system.attributes.senses.ranges.darkvision", value: 60 }] } }]
});

const withGoggles = () => env.token({ items: [goggles()], owners: ["p1"] });

test("a prompt card keeps only ids for its options", async () => {
  env.setUser("gm");
  const token = withGoggles();
  const result = checkToken(token).result;
  const msg = await postPrompt(token, result, "sig");
  assert.deepEqual(msg.getFlag("dark-vision-check", "options"), result.options.map(optionRef));
  assert.deepEqual(Object.keys(msg.getFlag("dark-vision-check", "options")[0]).sort(), ["effectId", "itemId", "kind"]);
});

test("a card a player made gets no buttons wired", async () => {
  env.setUser("gm");
  const token = withGoggles();
  const real = await postPrompt(token, checkToken(token).result, "sig");
  const forged = await env.card({ content: real.content, flags: structuredClone(real.flags) }, player.id);
  const card = render(forged);
  assert.ok(card.buttons.length > 0);
  assert.ok(card.buttons.every(b => b.listeners.length === 0), "no listener on a player's card");
  assert.equal(render(real).get("option", 0).listeners.length, 1, "the GM's card is wired");
});

test("an option button uses the fresh option, not what the card says it does", async () => {
  env.setUser("gm");
  const token = withGoggles();
  const msg = await postPrompt(token, checkToken(token).result, "sig");
  // Old or tampered data in the flags: steps that would attune. The fresh check says equip and enable only.
  msg.flags["dark-vision-check"].options[0].steps = { attune: true, equip: true, enable: true };
  env.setUser("p1");
  await render(msg).get("option", 0).click();
  const item = token.actor.items.get("gog");
  assert.equal(item.system.equipped, true);
  assert.equal(item.system.attuned, undefined, "nothing attuned");
  assert.equal(item.effects.get("fx").disabled, false);
  env.setUser("gm");
});

test("an option the sheet no longer has is out of date", async () => {
  env.setUser("gm");
  const token = withGoggles();
  const msg = await postPrompt(token, checkToken(token).result, "sig");
  await token.actor.items.get("gog").delete();
  const before = logged(env).length;
  await render(msg).get("option", 0).click();
  const err = logged(env).slice(before).find(l => l.level === "error");
  assert.match(String(err?.msg), /card option/);
});

test("a player pressing a GM button changes nothing", async () => {
  env.setUser("gm");
  const token = withGoggles();
  const msg = await postPrompt(token, checkToken(token).result, "sig");
  const warned = env.notes.length;
  env.setUser("p1");
  await render(msg).get("override").click();
  env.setUser("gm");
  assert.equal(token.actor.effects.size, 0, "no override effect");
  assert.ok(env.notes.length > warned, "the player is told it is GM only");
});

test("a report's fix button applies the fresh fix picked by its key", async () => {
  env.setUser("gm");
  env.store.set("dark-vision-check.fixMode", "button");
  const token = env.token({ senses: { darkvision: 30 }, source: { darkvision: 30 } });
  token.actor.system.details.race = null;
  token.sight.enabled = false;
  const rows = [checkToken(token)];
  const msg = await postReport(token.parent, rows);
  const keys = msg.getFlag("dark-vision-check", "rows")[0].problems;
  assert.ok(keys.every(k => typeof k === "string"), "problems kept as keys");
  const j = keys.indexOf("sight-disabled:");
  assert.ok(j >= 0);
  await render(msg).get("fix", `0.${j}`).click();
  assert.equal(token.sight.enabled, true);
  env.store.set("dark-vision-check.fixMode", "auto");
});

test("fix all fixes only tokens on the report's scene, from a fresh check", async () => {
  env.setUser("gm");
  env.store.set("dark-vision-check.fixMode", "button");
  const here = env.token();
  here.sight.enabled = false;
  const elsewhere = env.token();
  elsewhere.sight.enabled = false;
  const msg = await postReport(here.parent, [checkToken(here)]);
  msg.flags["dark-vision-check"].rows.push({ tokenUuid: elsewhere.uuid, problems: ["sight-disabled:"] });
  await render(msg).get("fix-all").click();
  assert.equal(here.sight.enabled, true);
  assert.equal(elsewhere.sight.enabled, false, "a token on another scene is left alone");
  env.store.set("dark-vision-check.fixMode", "auto");
});
