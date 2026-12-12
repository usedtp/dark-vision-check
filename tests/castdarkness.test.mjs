// dnd5e 6.1.2 casts Darkness as a map area only (module/canvas/template-placement.mjs): a Region named
// "<spell> [<user>]", the spell in flags.dnd5e.item, a circle shape in pixels. No darkness source is made, so the
// module reads the area as magical Darkness (2024 PHB: Darkvision can't see through it). Grid 100 px = 5 ft, 15 ft = 300 px.
import { test } from "node:test";
import assert from "node:assert/strict";
import { setup } from "./helpers/env.mjs";

const env = setup();
const { environment, snapshot, isCastDarkness } = await import("../scripts/snapshot.mjs");
const { evaluate } = await import("../scripts/rules.mjs");
const { registerChecks } = await import("../scripts/check.mjs");
registerChecks();

const caster = env.actor({ id: "caster", name: "Caster", items: [
  { id: "dark", name: "Darkness", type: "spell", system: { level: 2, identifier: "darkness" } },
  { id: "fog", name: "Fog Cloud", type: "spell", system: { level: 1, identifier: "fog-cloud" } }
] });

/** The area dnd5e makes when a spell is cast, centred dx px right of the token's centre. */
async function castArea(token, itemId, dx = 0, name) {
  const c = token.object.getCenterPoint({ x: token.x, y: token.y });
  const item = caster.items.get(itemId);
  const [r] = await token.parent.createEmbeddedDocuments("Region", [{
    name: name ?? `${item?.name} [GM]`, shapes: [{ type: "circle", x: c.x + dx, y: c.y, radius: 300, rotation: 0 }],
    flags: { dnd5e: { item: item?.uuid ?? "Actor.caster.Item.gone", spellLevel: 2 } }
  }]);
  return r;
}

/** A token with Darkvision 60 on a dark scene on the canvas, with no darkness source anywhere. */
function darkvisionToken() {
  const token = env.token({ senses: { darkvision: 60 }, source: { darkvision: 60 } });
  env.onCanvas(token, { darkness: false });
  return token;
}

test("a cast Darkness over the token is magical Darkness; 20 ft away it is not", async () => {
  const token = darkvisionToken();
  assert.equal(environment(token).magicDark, false, "no Darkness yet");
  const r = await castArea(token, "dark", 400); // 20 ft away
  assert.equal(environment(token).magicDark, false, "outside the 15-ft sphere");
  await r.update({ shapes: [{ type: "circle", x: r.shapes[0].x - 300, y: r.shapes[0].y, radius: 300 }] }); // 5 ft away
  assert.equal(environment(token).magicDark, true, "inside the sphere");
});

test("inside a cast Darkness, Darkvision alone can't see: the token is prompted", async () => {
  const token = darkvisionToken();
  assert.equal(evaluate(snapshot(token)).needsPrompt, false, "Darkvision sees in plain darkness");
  await castArea(token, "dark");
  const r = evaluate(snapshot(token));
  assert.equal(r.needsPrompt, true);
});

test("another spell's area and a hand-drawn Region are not Darkness", async () => {
  const token = darkvisionToken();
  await castArea(token, "fog");
  await token.parent.createEmbeddedDocuments("Region", [{ name: "Darkness [GM]", shapes: [{ type: "circle", x: 0, y: 0, radius: 9999 }] }]);
  assert.equal(environment(token).magicDark, false);
});

test("a cast Darkness whose spell is gone is known by its name", async () => {
  const token = darkvisionToken();
  const r = await castArea(token, "gone", 0, "Darkness [Player 1]");
  assert.equal(isCastDarkness(r), true);
  assert.equal(environment(token).magicDark, true);
});

test("casting, moving or ending a Darkness checks the scene again; another spell's area does not", async t => {
  const token = darkvisionToken();
  const scene = token.parent;
  const timer = t.mock.method(globalThis, "setTimeout");
  const dark = await castArea(token, "dark");
  await env.settle();
  const afterCast = timer.mock.callCount();
  assert.ok(afterCast >= 1, "cast: a check is scheduled");
  await castArea(token, "fog");
  await env.settle();
  assert.equal(timer.mock.callCount(), afterCast, "Fog Cloud: nothing");
  await scene.deleteEmbeddedDocuments("Region", [dark.id]);
  await env.settle();
  assert.ok(timer.mock.callCount() > afterCast, "ended: checked again");
});
