import { MODULE_ID, cfg } from "./settings.mjs";
import { log } from "./diag.mjs";
import { lightData, findOil, LIGHT_SPELLS } from "./rules.mjs";
import { FLAG_LIT, FLAG_OVERRIDE, FLAG_SCENE, unitScale, syncOn, inScope } from "./snapshot.mjs";

/* Everything that changes a document: fixes, lighting a source, the GM override. */

const L = (key, data) => (data ? game.i18n.format(`DVC.${key}`, data) : game.i18n.localize(`DVC.${key}`));
const SENSE_KEY = sense => `system.attributes.senses.ranges.${sense}`;
const change = (sense, value, type) => ({ key: SENSE_KEY(sense), value: Number(value), type, phase: "initial", priority: null });

/* ---------------- fixes ---------------- */

/** Apply one fix from rules.evaluate(). Returns a short text of what changed. */
export async function applyFix(tokenDoc, fix) {
  const actor = tokenDoc.actor;
  switch (fix.type) {
    case "setting-sync":
      await game.settings.set("dnd5e", "senseVisionSync", true);
      return L("fixed.sync");
    case "species-item": {
      const item = actor.items.get(fix.itemId);
      if (!item) throw new Error("species item not found");
      await item.update({ "system.senses.ranges.darkvision": fix.value });
      return L("fixed.species", { item: item.name, value: fix.value ?? 0 });
    }
    case "actor-sense-clear":
      await actor.update({ [SENSE_KEY(fix.sense)]: null });
      return L("fixed.actorSense", { sense: fix.sense });
    case "token-sight-on":
      await tokenDoc.update({ "sight.enabled": true });
      if (tokenDoc.isLinked && actor.prototypeToken) await actor.update({ "prototypeToken.sight.enabled": true });
      return L("fixed.sightOn");
    case "token-sight-range":
      await tokenDoc.update({ "sight.range": fix.range, "sight.visionMode": "darkvision" });
      return L("fixed.sightRange", { range: fix.range });
    case "token-detection":
      await tokenDoc.update({ [`detectionModes.${fix.mode}`]: { enabled: true, range: fix.range } });
      return L("fixed.detection", { mode: fix.mode, range: fix.range });
    case "item-effect": {
      const item = actor.items.get(fix.itemId);
      if (!item) throw new Error("item not found");
      await item.createEmbeddedDocuments("ActiveEffect", [{
        name: item.name, img: item.img, type: "base", transfer: true, disabled: false,
        system: { changes: Object.entries(fix.senses).map(([s, v]) => change(s, v, fix.mode)), magical: true },
        flags: { [MODULE_ID]: { created: true } }
      }]);
      return L("fixed.itemEffect", { item: item.name });
    }
    case "effect-value": {
      const effect = actor.effects.get(fix.effectId);
      if (!effect) throw new Error("effect not found");
      const changes = foundry.utils.deepClone(effect.system?.changes ?? []).map(c => (c.key?.endsWith(`.${fix.sense}`) ? { ...c, value: Number(fix.value) } : c));
      await effect.update({ "system.changes": changes });
      return L("fixed.effectValue", { name: effect.name, value: fix.value });
    }
    default:
      throw new Error(`unknown fix ${fix.type}`);
  }
}

/* ---------------- light sources ---------------- */

const currentLight = tokenDoc => {
  const l = tokenDoc._source?.light ?? {};
  return { bright: l.bright ?? 0, dim: l.dim ?? 0, angle: l.angle ?? 360 };
};

async function shine(tokenDoc, src, extra = {}) {
  const existing = tokenDoc.getFlag(MODULE_ID, FLAG_LIT);
  const prev = existing?.prev ?? currentLight(tokenDoc);
  const light = lightData(src, unitScale(tokenDoc.parent));
  await tokenDoc.update({
    light,
    [`flags.${MODULE_ID}.${FLAG_LIT}`]: { key: src.key, name: src.name, prev, litAt: game.time?.worldTime ?? 0, burn: null, ...extra }
  });
  log().info("light on", { token: tokenDoc.name, source: src.name, ...light });
  return light;
}

/** Light a torch, lamp, lantern, candle or glowing magic item the actor carries. */
export async function lightItem(tokenDoc, opt) {
  const actor = tokenDoc.actor;
  const item = actor.items.get(opt.itemId);
  if (!item) throw new Error("light source not found on the sheet");
  let burn = null;
  if (cfg.lightUpkeep && opt.fuel) {
    const used = opt.fuel === "oil" ? actor.items.get(findOil(actor.items.map(i => ({ id: i.id, name: i.name, identifier: i.system?.identifier, quantity: i.system?.quantity })))?.id) : item;
    if (!used) { ui.notifications.warn(L("warn.noOil", { item: item.name })); return null; }
    const qty = Number(used.system?.quantity) || 0;
    if (qty <= 0) { ui.notifications.warn(L("warn.noneLeft", { item: used.name })); return null; }
    await used.update({ "system.quantity": qty - 1 });
    burn = opt.burn ?? null;
  }
  return shine(tokenDoc, opt, { itemId: item.id, burn });
}

/** Put the module's light out and give the token back the light it had before. */
export async function extinguish(tokenDoc, reason = "player") {
  const lit = tokenDoc.getFlag(MODULE_ID, FLAG_LIT);
  if (!lit) return false;
  await tokenDoc.update({ light: lit.prev ?? { bright: 0, dim: 0, angle: 360 } });
  await tokenDoc.unsetFlag(MODULE_ID, FLAG_LIT);
  log().info("light out", { token: tokenDoc.name, source: lit.name, reason });
  return true;
}

/** Cast a light or sight spell, or read a scroll of one. The system runs the spell; light spells then light the token. */
export async function useSpell(tokenDoc, opt) {
  const item = tokenDoc.actor.items.get(opt.itemId);
  if (!item) throw new Error("spell or scroll not found on the sheet");
  const used = await item.use();
  if (!used) return null;
  // The Light Cantrip module runs the Light spell itself.
  const handledElsewhere = opt.key === "light" && opt.kind === "cast" && game.modules.get("light-cantrip")?.active;
  if (opt.key in LIGHT_SPELLS && !handledElsewhere) await shine(tokenDoc, opt, { itemId: null, spell: opt.key, burn: LIGHT_SPELLS[opt.key].duration ?? null });
  return used;
}

/** Wear or switch on an item that grants a sense. Attuning takes a Short Rest (DMG), so it is never done here. */
export async function activateItem(tokenDoc, opt) {
  const item = tokenDoc.actor.items.get(opt.itemId);
  if (!item) throw new Error("item not found on the sheet");
  const update = {};
  if (opt.steps.equip) update["system.equipped"] = true;
  if (Object.keys(update).length) await item.update(update);
  if (opt.steps.enable) await item.effects.get(opt.effectId)?.update({ disabled: false });
  log().info("sense item on", { token: tokenDoc.name, item: item.name, steps: opt.steps });
  return true;
}

/** Run one option from a prompt card. */
export async function doOption(tokenDoc, opt) {
  if (opt.blocked) { ui.notifications.warn(L(`blocked.${opt.blocked}`, { item: opt.name })); return null; }
  if (opt.kind === "light-item") return lightItem(tokenDoc, opt);
  if (opt.kind === "cast" || opt.kind === "scroll") return useSpell(tokenDoc, opt);
  if (opt.kind === "activate-item") return activateItem(tokenDoc, opt);
  throw new Error(`unknown option ${opt.kind}`);
}

/* ---------------- GM override ---------------- */

const overrideEffect = actor => actor.effects.find(e => e.getFlag(MODULE_ID, FLAG_OVERRIDE));

/** Longest straight line on the scene, in scene units: far enough to see everything. */
function fullRange(scene) {
  const d = scene?.dimensions ?? canvas?.dimensions;
  if (!d?.size) return 1000;
  return Math.ceil(Math.hypot(d.sceneWidth ?? d.width, d.sceneHeight ?? d.height) / d.size * (d.distance ?? 5));
}

/** GM: let a token see in the dark. mode "range" gives Darkvision out to `range`; "full" covers the whole scene. */
export async function setOverride(tokenDoc, { mode = cfg.overrideMode, range = cfg.overrideRange } = {}) {
  if (!game.user.isGM) throw new Error("only the GM can override vision");
  const actor = tokenDoc.actor;
  const full = mode !== "range";
  const value = full ? fullRange(tokenDoc.parent) : Math.max(1, Math.round(Number(range) || 60));
  const data = {
    name: L("override.effectName"), img: "icons/svg/eye.svg", type: "base", disabled: false, transfer: false,
    system: { changes: [change("darkvision", value, "upgrade")] },
    flags: { [MODULE_ID]: { [FLAG_OVERRIDE]: { mode: full ? "full" : "range", range: value } } }
  };
  const existing = overrideEffect(actor);
  if (existing) await existing.update({ "system.changes": data.system.changes, [`flags.${MODULE_ID}.${FLAG_OVERRIDE}`]: data.flags[MODULE_ID][FLAG_OVERRIDE] });
  else await actor.createEmbeddedDocuments("ActiveEffect", [data]);

  // dnd5e copies the range onto the token but never switches vision on, and copies nothing when its sync is off.
  const src = tokenDoc._source?.sight ?? {};
  const prev = tokenDoc.getFlag(MODULE_ID, FLAG_OVERRIDE)?.prev ?? { enabled: !!src.enabled, range: src.range ?? 0, visionMode: src.visionMode ?? "basic" };
  const update = { "sight.enabled": true, [`flags.${MODULE_ID}.${FLAG_OVERRIDE}`]: { mode: full ? "full" : "range", range: value, prev } };
  if (!syncOn()) Object.assign(update, { "sight.range": value, "sight.visionMode": "darkvision" });
  await tokenDoc.update(update);
  log().info("override on", { token: tokenDoc.name, mode: full ? "full" : "range", range: value });
  return value;
}

export async function clearOverride(tokenDoc) {
  if (!game.user.isGM) throw new Error("only the GM can override vision");
  const effect = overrideEffect(tokenDoc.actor);
  if (effect) await effect.delete();
  const flag = tokenDoc.getFlag(MODULE_ID, FLAG_OVERRIDE);
  if (flag) {
    if (flag.prev) await tokenDoc.update({ "sight.enabled": flag.prev.enabled, "sight.range": flag.prev.range, "sight.visionMode": flag.prev.visionMode });
    await tokenDoc.unsetFlag(MODULE_ID, FLAG_OVERRIDE);
  }
  if (effect || flag) log().info("override off", { token: tokenDoc.name });
  return !!(effect || flag);
}

export const hasOverride = tokenDoc => !!(tokenDoc.getFlag(MODULE_ID, FLAG_OVERRIDE) || overrideEffect(tokenDoc.actor));
export const sceneOverridden = scene => !!scene?.getFlag(MODULE_ID, FLAG_SCENE);

/** GM: everyone in scope on this scene can see. No checks or prompts while it is on. */
export async function setSceneOverride(scene, on) {
  if (!game.user.isGM) throw new Error("only the GM can override vision");
  if (on) await scene.setFlag(MODULE_ID, FLAG_SCENE, true);
  else await scene.unsetFlag(MODULE_ID, FLAG_SCENE);
  for (const tokenDoc of scene.tokens) {
    if (!inScope(tokenDoc)) continue;
    if (on) await setOverride(tokenDoc, { mode: "full" });
    else await clearOverride(tokenDoc);
  }
  log().info(`scene override ${on ? "on" : "off"}`, { scene: scene.name });
  return on;
}
