import { MODULE_ID, TITLE, registerSettings } from "./settings.mjs";
import { checkToken, runToken, registerChecks } from "./check.mjs";
import { doOption, extinguish, setOverride, clearOverride, applyFix } from "./actions.mjs";
import { findPrompt, trusted } from "./cards.mjs";
import { startDryRun } from "./copy.mjs";
import { api as branchApi } from "./api.mjs";
import { fixtureData, saveFixtures } from "./fixtures.mjs";
import { partySummary } from "./rules.mjs";
import { giveBack, droppedFlag, isUnconscious } from "./drop.mjs";
import { sceneDark, snapshot } from "./snapshot.mjs";
import { robeStep } from "./selftest-robe.mjs";
import { log } from "./diag.mjs";
import { devilSightStep } from "./selftest-devilsight.mjs";
import { castDarknessStep } from "./selftest-castdarkness.mjs";

/*
 * Live self-test, run by usedtp Logger in the GM's browser once per module version.
 * On a pitch-dark scene: a test human cannot see, lights a torch, puts on Goggles of Night, gets a DM override.
 * A test dwarf has 120 ft from its species, and a wrong value on the sheet is found and fixed.
 * Features (run one with the dry run's `only`): dark, card, torch, drop, goggles, override, tremorsense, fixes, devilsight, castdarkness, summary, fixtures.
 * Every feature starts from the human in the dark with nothing lit, and leaves it that way.
 */

const DARK = { environment: { darknessLevel: 1, globalLight: { enabled: false } }, tokenVision: true };
const proto = { actorLink: true, sight: { enabled: true } };

export async function suite(t) {
  for (const pack of ["dnd5e.equipment24", "dnd5e.origins24"]) {
    if (!game.packs.get(pack)) return t.skip(`${pack} compendium not found`);
  }
  await t.scene(DARK);
  const human = await t.actor({ name: "Test Human", type: "character", prototypeToken: { ...proto, disposition: 1 } });
  const dwarf = await t.actor({ name: "Test Dwarf", type: "character", prototypeToken: { ...proto, disposition: 1 } });
  await t.items(human, "dnd5e.origins24", ["Human"]);
  await t.items(dwarf, "dnd5e.origins24", ["Dwarf"]);
  const made = await t.items(human, "dnd5e.equipment24", ["Torch", "Goggles of Night"]);
  const byName = name => made.find(i => i.name === name);
  const torch = byName("Torch"), goggles = byName("Goggles of Night");
  if (!torch || !goggles) throw new Error("Torch or Goggles of Night not made");
  const humanTok = await t.token(human, { x: 200, y: 200 });
  const dwarfTok = await t.token(dwarf, { x: 900, y: 700 });
  const verdict = tok => checkToken(tok).result;
  const option = (tok, kind, itemId) => verdict(tok).options.find(o => o.kind === kind && o.itemId === itemId);
  const darkvision = actor => actor.system.attributes.senses.ranges.darkvision ?? 0;

  await t.feature("dark", async () => {
    await t.step("a human in the dark cannot see and is offered the torch", async () => {
      await t.waitFor(() => human.system.details.race?.name === "Human", { message: "species set on the human" });
      const r = verdict(humanTok);
      t.ok(r.envKnown, "scene is on the canvas");
      t.ok(r.dark, "the spot is dark");
      t.equal(r.hasSense, false, "no sense");
      t.ok(r.needsPrompt, "needs a prompt");
      const o = option(humanTok, "light-item", torch.id);
      t.ok(o, "torch offered");
      t.equal(o.bright, 20, "torch bright radius");
      t.equal(o.extra, 20, "torch dim beyond bright");
    });

    await t.step("at darkness 0 the same human can see and is not prompted", async () => {
      const scene = humanTok.parent;
      await scene.update({ "environment.darknessLevel": 0 });
      await t.waitFor(() => !verdict(humanTok).dark, { timeout: 15000, message: "daylight at darkness 0" });
      const r = verdict(humanTok);
      t.ok(r.canSee && !r.needsPrompt, "can see, no prompt");
      await scene.update({ "environment.darknessLevel": 1 });
      await t.waitFor(() => verdict(humanTok).needsPrompt, { timeout: 15000, message: "dark again at darkness 1" });
    });

    await t.step("automatic checks skip the self-test scene", async () => {
      // Token and darkness changes above would have posted a card by now.
      await new Promise(r => setTimeout(r, 1500));
      t.equal(findPrompt(humanTok.uuid), null, "no automatic prompt card");
    });
  });

  await t.feature("card", async () => {
    await t.step("the prompt card is whispered to the GM with every button", async () => {
      await runToken(humanTok, { manual: true });
      const msg = await t.waitFor(() => findPrompt(humanTok.uuid), { message: "prompt card" });
      t.ok(msg.whisper.includes(game.user.id), "whispered to the GM");
      for (const a of ["option", "override", "recheck", "report-error", "report-unclear"]) t.ok(msg.content.includes(`data-dvc="${a}"`), `card has ${a}`);
    });

    await t.step("pressing the torch button on the card lights the token", async () => {
      await runToken(humanTok, { manual: true });
      const msg = await t.waitFor(() => findPrompt(humanTok.uuid), { message: "prompt card" });
      const idx = (msg.getFlag(MODULE_ID, "options") ?? []).findIndex(o => o.kind === "light-item" && o.itemId === torch.id);
      t.ok(idx >= 0, "torch on the card");
      await pressOnCard(t, msg, `button[data-dvc="option"][data-idx="${idx}"]`);
      await t.waitFor(() => humanTok.light.bright === 20, { message: "token light from the card button" });
      await extinguish(humanTok);
      await t.waitFor(() => !humanTok.light.bright && !humanTok.light.dim, { message: "token light off" });
    });
  });

  await t.feature("torch", async () => {
    await t.step("lighting the torch lights the token and closes the prompt", async () => {
      await doOption(humanTok, option(humanTok, "light-item", torch.id));
      await t.waitFor(() => humanTok.light.bright === 20 && humanTok.light.dim === 40, { message: "token light 20 / 40" });
      await t.waitFor(() => !verdict(humanTok).dark, { message: "spot is lit" });
      t.ok(verdict(humanTok).canSee, "can see by torchlight");
      await runToken(humanTok, { manual: true });
      await t.waitFor(() => !findPrompt(humanTok.uuid), { message: "prompt closed" });
    });

    await t.step("putting the torch out restores the dark", async () => {
      await extinguish(humanTok);
      await t.waitFor(() => !humanTok.light.dim && !humanTok.light.bright, { message: "token light off" });
      await t.waitFor(() => verdict(humanTok).needsPrompt, { message: "dark again" });
    });
  });

  await t.feature("drop", async () => {
    await t.step("an Unconscious human drops the lit torch on its square, and gets it back once awake", async () => {
      const scene = humanTok.parent;
      const droppedLight = () => scene.lights.find(l => droppedFlag(l)?.tokenUuid === humanTok.uuid);
      await doOption(humanTok, option(humanTok, "light-item", torch.id));
      await t.waitFor(() => humanTok.light.bright === 20, { message: "torch lit" });
      await human.toggleStatusEffect("unconscious", { active: true });
      try {
        await t.waitFor(() => isUnconscious(human), { message: "dnd5e Unconscious effect on the actor" });
        const light = await t.waitFor(() => droppedLight(), { timeout: 15000, message: "scene light made where the human fell" });
        t.equal(light.config.bright, 20, "dropped torch bright 20");
        t.equal(light.config.dim, 40, "dropped torch dim 40");
        await t.waitFor(() => !humanTok.light.bright && !humanTok.light.dim, { message: "token light off" });
        t.equal((await giveBack(light)).reason, "unconscious", "cannot take it back while Unconscious");
      } finally {
        await human.toggleStatusEffect("unconscious", { active: false });
      }
      await t.waitFor(() => !isUnconscious(human), { message: "awake" });
      const out = await giveBack(droppedLight());
      t.ok(out.ok, `given back (${out.reason ?? "ok"})`);
      await t.waitFor(() => humanTok.light.bright === 20 && !droppedLight(), { message: "torch back in hand, none on the ground" });
      await extinguish(humanTok);
      await t.waitFor(() => !humanTok.light.bright && !humanTok.light.dim, { message: "token light off" });
    });
  });

  await t.feature("goggles", async () => {
    await t.step("Goggles of Night are offered while off, and give Darkvision 60 once on", async () => {
      const o = option(humanTok, "activate-item", goggles.id);
      t.ok(o, "goggles offered");
      t.equal(o.blocked, null, "goggles need no attunement");
      await doOption(humanTok, o);
      await t.waitFor(() => darkvision(human) === 60, { message: "Darkvision 60 on the sheet" });
      const r = verdict(humanTok);
      t.ok(r.canSee, "can see with the goggles");
      t.ok(humanTok.sight.range >= 60, `token sight follows the sheet (got ${humanTok.sight.range})`);
      await goggles.update({ "system.equipped": false });
      await t.waitFor(() => darkvision(human) === 0, { message: "goggles off again" });
    });
  });

  await t.feature("override", async () => {
    await t.step("DM override gives Darkvision and clears cleanly", async () => {
      await setOverride(humanTok, { mode: "range", range: 60 });
      await t.waitFor(() => darkvision(human) === 60, { message: "override Darkvision 60" });
      const r = verdict(humanTok);
      t.ok(r.overridden && r.canSee, "overridden and can see");
      await clearOverride(humanTok);
      await t.waitFor(() => darkvision(human) === 0, { message: "override removed" });
      t.ok(!human.effects.find(e => e.getFlag(MODULE_ID, "override")), "no override effect left");
    });
  });

  await t.feature("tremorsense", async () => {
    await t.step("Tremorsense is a detection mode, not sight: the token detects but is still prompted", async () => {
      await human.update({ "system.attributes.senses.ranges.tremorsense": 30 });
      await t.waitFor(() => verdict(humanTok).senses.tremorsense === 30, { message: "Tremorsense 30 on the sheet" });
      const r = verdict(humanTok);
      t.ok(r.tremorOnly, "tremorsense only");
      t.ok(r.needsPrompt, "still prompted for light");
      t.equal(humanTok.detectionModes.feelTremor?.range, 30, "dnd5e gave the token Feel Tremor at 30");
      t.ok(!(humanTok.sight.range > 0), `Tremorsense gives no sight range (got ${humanTok.sight.range})`);
      t.equal(r.problems.map(p => p.code).join(","), "", "problems");
      await human.update({ "system.attributes.senses.ranges.tremorsense": null });
    });
  });

  await t.feature("robe", () => robeStep(t, { verdict, applyFix, human, humanTok }));

  await t.feature("fixes", async () => {
    await t.step("a dwarf has Darkvision 120 from its species and no problems", async () => {
      await t.waitFor(() => dwarf.system.details.race?.name === "Dwarf", { message: "species set on the dwarf" });
      const r = verdict(dwarfTok);
      t.equal(r.senses.darkvision, 120, "Darkvision range");
      t.ok(r.canSee && !r.needsPrompt, "can see in the dark");
      t.equal(r.problems.map(p => p.code).join(","), "", "problems");
    });

    await t.step("a wrong Darkvision value on the sheet is found and fixed", async () => {
      await dwarf.update({ "system.attributes.senses.ranges.darkvision": 30 });
      const p = verdict(dwarfTok).problems.find(x => x.code === "actor-below-species");
      t.ok(p?.fix, "problem found with a fix");
      await applyFix(dwarfTok, p.fix);
      await t.waitFor(() => darkvision(dwarf) === 120, { message: "Darkvision back to 120" });
    });

    await t.step("token vision switched off is found and fixed", async () => {
      await dwarfTok.update({ "sight.enabled": false });
      const p = verdict(dwarfTok).problems.find(x => x.code === "sight-disabled");
      t.ok(p?.fix, "problem found with a fix");
      await applyFix(dwarfTok, p.fix);
      t.ok(dwarfTok.sight.enabled, "vision back on");
    });
  });

  await t.feature("devilsight", () => devilSightStep(t, { verdict, proto }));
  await t.feature("castdarkness", () => castDarknessStep(t, { verdict, dwarf, dwarfTok }));

  await t.feature("summary", async () => {
    await t.step("party summary on real data: the dwarf sees, the human needs light and carries the torch", async () => {
      const scene = humanTok.parent;
      t.ok(sceneDark(scene), "the self-test scene counts as dark");
      const entry = tok => { const r = verdict(tok); return { name: r.name, result: r, items: snapshot(tok).items, lit: null }; };
      const s = partySummary([entry(dwarfTok), entry(humanTok)]);
      t.ok(s.see.some(x => x.name === dwarfTok.name && x.sense === "darkvision" && x.range === 120), `dwarf sees by Darkvision 120 (got ${JSON.stringify(s.see)})`);
      t.ok(s.need.some(x => x.name === humanTok.name), `human needs light (got ${JSON.stringify(s.need)})`);
      t.ok(s.carried.some(x => x.item === torch.name && x.name === humanTok.name && x.quantity >= 1), `torch carried (got ${JSON.stringify(s.carried)})`);
      await scene.update({ "environment.darknessLevel": 0 });
      try {
        await t.waitFor(() => !sceneDark(scene), { message: "not dark at darkness 0" });
      } finally {
        await scene.update({ "environment.darknessLevel": 1 });
      }
    });
  });

  await t.feature("fixtures", async () => {
    await t.step("real actor, item, spell and token data is saved for the Node tests", async () => {
      const spells = game.packs.get("dnd5e.spells24") ? await t.items(human, "dnd5e.spells24", ["Light", "Darkvision"]) : [];
      await goggles.update({ "system.equipped": true });   // an item effect that gives a sense, live
      try {
        await t.waitFor(() => darkvision(human) === 60, { message: "Darkvision 60 from the goggles" });
        const data = fixtureData({ human: humanTok, dwarf: dwarfTok }, { spellsPack: spells.length > 0 });
        t.equal(data.tokens.dwarf.snapshot.species?.darkvision, 120, "dwarf species Darkvision captured");
        t.equal(data.tokens.human.snapshot.senses.darkvision, 60, "human goggles Darkvision captured");
        const path = await saveFixtures(data);
        log().info("fixtures saved", { path, foundry: data.foundry, system: data.system.version });
      } finally {
        await goggles.update({ "system.equipped": false });
        for (const s of spells) await s.delete();
        await t.waitFor(() => darkvision(human) === 0, { message: "goggles off again" });
      }
    });
  });

  // Only cards a GM made, about the sandbox tokens (a player can post a card with these flags).
  for (const m of game.messages.filter(x => trusted(x) && x.getFlag(MODULE_ID, "kind") && [humanTok.uuid, dwarfTok.uuid].includes(x.getFlag(MODULE_ID, "tokenUuid")))) await m.delete();
  for (const m of game.messages.filter(x => trusted(x) && x.getFlag(MODULE_ID, "kind") === "report" && x.getFlag(MODULE_ID, "sceneId") === humanTok.parent.id)) await m.delete();
}

/** Press a button on a chat card. Opens the chat tab first so the card is drawn; a collapsed sidebar is put back. */
async function pressOnCard(t, message, selector) {
  const collapsed = ui.sidebar?.expanded === false;
  if (collapsed) ui.sidebar.expand();
  try {
    ui.chat?.activate?.();
    return await t.press(`[data-message-id="${message.id}"] ${selector}`, { label: `card button ${selector}` });
  } finally {
    if (collapsed) ui.sidebar.collapse();
  }
}

/**
 * usedtp Logger's dry run (DV-5): it imports this file from a branch, so the branch's scripts load next to the
 * installed copy. While the run lasts the branch copy acts (its hooks, its api) and the installed copy stands aside.
 * Afterwards the installed copy acts again; the branch's hooks stay until reload but do nothing. The world must run
 * Dark Vision Check 1.5.0 or newer, or both copies act during the run.
 */
export async function dryRunSetup() {
  const mod = game.modules.get(MODULE_ID);
  const installedApi = mod.api;
  const stop = startDryRun();
  try {
    registerSettings();
    registerChecks();
    mod.api = branchApi;
  } catch (err) {
    stop();
    mod.api = installedApi;
    throw err;
  }
  return { suite, title: TITLE, cleanup: () => { mod.api = installedApi; stop(); } };
}
