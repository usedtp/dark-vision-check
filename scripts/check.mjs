import { MODULE_ID, cfg } from "./settings.mjs";
import { log } from "./diag.mjs";
import { onHook } from "./copy.mjs";
import { evaluate, signature, partySummary } from "./rules.mjs";
import { snapshot, inScope, sceneUnlit, sceneDark, isCastDarkness, FLAG_LIT } from "./snapshot.mjs";
import { applyFix, doOption, extinguish, setOverride, clearOverride, hasOverride, setSceneOverride, sceneOverridden } from "./actions.mjs";
import { L, postPrompt, postReport, postNote, postDropped, settleDropped, findPrompt, closePrompt, anyPrompt, registerCards, sameOption, problemKey } from "./cards.mjs";
import { FLAG_DROPPED, isUnconsciousEffect, isUnconscious, tokensOf, dropLight, giveBack, putOut } from "./drop.mjs";

/* Runs the check and reacts to the triggers. Everything here runs in the active GM's browser. */

export const isActiveGM = () => !!game.user?.isGM && game.users?.activeGM?.id === game.user.id;

const tried = new Set();          // auto-fixes already attempted this session: "tokenUuid:code"
const lastReport = new Map();     // sceneId -> signature of the last automatic report
const timers = new Map();

export function checkToken(tokenDoc) {
  const snap = snapshot(tokenDoc);
  const result = evaluate(snap, { tremorCounts: cfg.tremorCounts, upkeep: cfg.lightUpkeep });
  return { tokenDoc, snap, result, fixed: [] };
}

/*
 * Fixes the GM sees first stay off auto: setting-sync changes a dnd5e world setting, so it is a report button only
 * (DV-7). Rows are fixed one at a time, so linked actors never get racing updates.
 */
const MANUAL_ONLY = new Set(["setting-sync"]);

async function autoFix(row) {
  let changed = false;
  for (const p of row.result.problems) {
    if (!p.fix || MANUAL_ONLY.has(p.fix.type)) continue;
    const key = `${row.tokenDoc.uuid}:${p.code}:${JSON.stringify(p.fix)}`;
    if (tried.has(key)) continue;
    tried.add(key);
    try {
      row.fixed.push(await applyFix(row.tokenDoc, p.fix));
      changed = true;
    } catch (err) {
      log().error(`auto-fix ${p.code} failed`, err, { token: row.tokenDoc.name, fix: p.fix });
    }
  }
  if (!changed) return row;
  const again = checkToken(row.tokenDoc);
  again.fixed = row.fixed;
  log().info("auto-fixed", { token: row.tokenDoc.name, fixed: row.fixed, left: again.result.problems.map(p => p.code) });
  return again;
}

async function syncPrompt(row) {
  const { tokenDoc, result } = row;
  const open = findPrompt(tokenDoc.uuid);
  // An Unconscious creature is unaware of its surroundings (PHB): lighting a torch is not something it can do.
  if (!result.needsPrompt || sceneOverridden(tokenDoc.parent) || isUnconscious(tokenDoc.actor)) {
    if (open) await closePrompt(open);
    return;
  }
  // The scene is not on this browser's canvas, so lights and darkness at the spot are unknown (DV-2). Send nothing new
  // and leave an open card as it is; the check runs again when the GM views the scene (canvasReady).
  if (!result.envKnown) return;
  const sig = signature(result);
  if (open?.getFlag(MODULE_ID, "sig") === sig) return;
  if (open) await closePrompt(open);
  await postPrompt(tokenDoc, result, sig);
  log().info("prompt sent", { token: tokenDoc.name, options: result.options.map(o => `${o.kind}:${o.name}${o.blocked ? ` (${o.blocked})` : ""}`) });
}

async function process(scene, tokenDocs, { manual = false, whole = true } = {}) {
  let rows = tokenDocs.filter(t => t.actor).map(checkToken);
  if (cfg.fixMode === "auto") {
    const fixedRows = [];
    for (const row of rows) fixedRows.push(await autoFix(row));
    rows = fixedRows;
  }
  for (const row of rows) await syncPrompt(row);

  const anyFixed = rows.some(r => r.fixed.length);
  const unlit = sceneUnlit(scene);
  const extra = { sceneOverride: sceneOverridden(scene), unlit };
  if (!whole) {
    // One token moved or changed: only a fix is worth a report.
    if (anyFixed) {
      const all = sceneRows(scene, rows[0]);
      await postReport(scene, all, { ...extra, summary: summaryFor(scene, all) });
    }
    return rows;
  }
  const summary = summaryFor(scene, rows);
  const sig = JSON.stringify([unlit, !!summary, rows.map(r => [r.tokenDoc.id, r.result.problems.map(p => p.code), r.result.needsPrompt])]);
  const news = ((unlit && rows.length) || summary || rows.some(r => r.result.problems.length || r.result.needsPrompt)) && lastReport.get(scene.id) !== sig;
  if (manual || anyFixed || news) await postReport(scene, rows, { ...extra, summary });
  lastReport.set(scene.id, sig);
  return rows;
}

/**
 * The party summary for a dark scene, or null. The party is the player-owned tokens among the rows checked. A scene
 * under the GM's scene override needs none: everyone sees there.
 */
function summaryFor(scene, rows) {
  if (cfg.darkSummary === false || sceneOverridden(scene) || !sceneDark(scene)) return null;
  const party = rows.filter(r => r.tokenDoc.actor?.hasPlayerOwner);
  if (!party.length) return null;
  return partySummary(party.map(r => ({ name: r.result.name, result: r.result, items: r.snap.items, lit: r.snap.token?.lit })));
}

/** Rows for the whole scene, reusing one row that was just processed. */
function sceneRows(scene, row) {
  return scene.tokens.filter(t => inScope(t)).map(t => (row && t.id === row.tokenDoc.id ? row : checkToken(t)));
}

/** Check every token in scope on a scene. manual = the GM asked, so a report is always posted. */
export async function runScene(scene = canvas?.scene, { manual = false } = {}) {
  if (!scene) return [];
  if (!isActiveGM()) {
    if (manual) ui.notifications.warn(L("warn.gmOnly"));
    return [];
  }
  const rows = await process(scene, scene.tokens.filter(t => inScope(t)), { manual });
  log().debug("scene checked", { scene: scene.name, manual, tokens: rows.length, blind: rows.filter(r => r.result.needsPrompt).map(r => r.result.name) });
  return rows;
}

export async function runToken(tokenDoc, { manual = false } = {}) {
  if (!isActiveGM() || !tokenDoc?.parent || !tokenDoc.actor) return null;
  if (!manual && !inScope(tokenDoc)) return null;
  const [row] = await process(tokenDoc.parent, [tokenDoc], { whole: false });
  return row;
}

function later(key, ms, fn) {
  clearTimeout(timers.get(key));
  timers.set(key, setTimeout(() => {
    timers.delete(key);
    log().guard(`check ${key}`, fn);
  }, ms));
}

/*
 * usedtp Logger runs every module's self-test on throwaway scenes. Automatic checks leave them alone; the logger
 * says which scenes those are (DV-8). Tested when the check is scheduled: by the time it would run, the scene may be
 * gone. Manual checks (the GM button, card buttons, the api) still work there.
 */
export const isSelfTestScene = scene => !!scene && globalThis.UsedtpLogger?.selfTest?.isSandbox?.(scene) === true;

function sceneLater(scene) {
  if (isSelfTestScene(scene)) return;
  later(`scene:${scene.id}`, 800, () => runScene(scene));
}

function tokenLater(tokenDoc) {
  if (isSelfTestScene(tokenDoc.parent)) return;
  later(`token:${tokenDoc.uuid}`, 600, () => runToken(tokenDoc));
}

/** Tokens of an actor that have a prompt open. Their card is refreshed when the sheet changes. */
function promptedTokens(actor) {
  if (!actor) return [];
  return actor.getActiveTokens(false, true).filter(t => findPrompt(t.uuid));
}

/** Put out lights whose time is up: a spell's duration always, a torch or lamp's fuel only with Light Upkeep on. */
async function burnOut() {
  const now = game.time.worldTime;
  for (const scene of game.scenes.filter(s => s.active || s.isView)) {
    for (const tokenDoc of scene.tokens) {
      const lit = tokenDoc.getFlag(MODULE_ID, FLAG_LIT);
      if (!lit?.burn || now < (lit.litAt ?? 0) + lit.burn) continue;
      if (!lit.spell && !cfg.lightUpkeep) continue;
      await extinguish(tokenDoc, "burned out");
      await postNote(tokenDoc, L("card.burnedOut", { name: tokenDoc.name, item: lit.name }));
      tokenLater(tokenDoc);
    }
    // A dropped torch or lamp burns down on the ground too (Light Upkeep only; dropped lights are never spells).
    if (!cfg.lightUpkeep) continue;
    for (const light of scene.lights ?? []) {
      const d = light.getFlag(MODULE_ID, FLAG_DROPPED);
      if (!d?.burn || now < (d.litAt ?? 0) + d.burn) continue;
      await putOut(light);
      const owner = typeof d.tokenUuid === "string" ? await fromUuid(d.tokenUuid) : null;
      await postNote(owner, L("drop.burnedOut", { item: d.name, name: d.by ?? "" }));
    }
  }
}

/** An Unconscious actor drops every held light it carries on active or viewed scenes, and the GM is told. */
async function dropAll(actor) {
  for (const tokenDoc of tokensOf(actor)) {
    const item = tokenDoc.getFlag(MODULE_ID, FLAG_LIT)?.name;
    const light = await dropLight(tokenDoc);
    if (light) await postDropped(tokenDoc, light, item);
  }
}

export function registerChecks() {
  // Plain try/catch, not log().guard: these run on busy hooks, and a throw should log once, not toast each time (DV-6).
  const gm = fn => (...args) => {
    if (!isActiveGM()) return;
    try {
      const out = fn(...args);
      if (out?.catch) out.catch(err => log().error("trigger failed", err));
    } catch (err) {
      log().error("trigger failed", err);
    }
  };
  // Hot hooks only matter while a prompt is open. Leave before anything else when none is (DV-6).
  const ifPrompts = fn => { const wrapped = gm(fn); return (...args) => { if (anyPrompt()) wrapped(...args); }; };

  onHook("canvasReady", gm(() => { if (cfg.autoScene && canvas.scene) sceneLater(canvas.scene); }));
  onHook("updateScene", gm((scene, changes) => {
    if (!cfg.autoScene) return;
    // A scene the GM activates gets a fresh report, so a dark scene opens with its party summary every time.
    if (changes.active === true) lastReport.delete(scene.id);
    if (changes.active === true || "environment" in changes) sceneLater(scene);
  }));
  onHook("createToken", gm(tokenDoc => { if (cfg.autoScene) tokenLater(tokenDoc); }));
  // dnd5e's Darkness spell, cast, moved or ended: its area (a Region) makes magical Darkness, so check the scene again.
  for (const hook of ["createRegion", "updateRegion", "deleteRegion"]) {
    onHook(hook, gm(region => { if (cfg.autoScene && region?.parent && isCastDarkness(region)) sceneLater(region.parent); }));
  }
  onHook("moveToken", gm(tokenDoc => { if (cfg.autoMove) tokenLater(tokenDoc); }));

  // Once a prompt is open, keep it current: close it when the token can see, refresh it when the options change.
  onHook("updateToken", ifPrompts((tokenDoc, changes) => {
    if (("light" in changes || "sight" in changes || "flags" in changes) && findPrompt(tokenDoc.uuid)) tokenLater(tokenDoc);
  }));
  onHook("updateActor", ifPrompts(actor => promptedTokens(actor).forEach(tokenLater)));
  for (const hook of ["createItem", "updateItem", "deleteItem"]) {
    onHook(hook, ifPrompts(item => promptedTokens(item.parent).forEach(tokenLater)));
  }
  for (const hook of ["createActiveEffect", "updateActiveEffect", "deleteActiveEffect"]) {
    onHook(hook, ifPrompts(effect => promptedTokens(effect.parent?.documentName === "Item" ? effect.parent.parent : effect.parent).forEach(tokenLater)));
  }
  onHook("updateWorldTime", gm(() => burnOut()));

  // PHB Unconscious: the creature drops whatever it is holding. A light falls lit on its square.
  const downed = effect => {
    const actor = effect?.parent;
    if (cfg.dropLights === false || actor?.documentName !== "Actor" || !isUnconsciousEffect(effect)) return null;
    return dropAll(actor);
  };
  onHook("createActiveEffect", gm(downed));
  onHook("updateActiveEffect", gm((effect, changes) => ("disabled" in (changes ?? {}) ? downed(effect) : null)));

  registerCards(cardHandlers);
}

/** Card buttons only the GM may press. A player's browser stops here even if the button is left on the card. */
function gmOnly() {
  if (game.user?.isGM) return true;
  ui.notifications.warn(L("warn.gmOnly"));
  return false;
}

/** A problem on a card, picked out of a fresh check of the token by its key. Old cards (before 1.2.0) stored the whole problem. */
function freshProblem(tokenDoc, ref) {
  const key = typeof ref === "string" ? ref : (ref && typeof ref === "object" ? problemKey(ref) : null);
  if (!tokenDoc?.actor || !key) return null;
  return checkToken(tokenDoc).result.problems.find(p => p.fix && problemKey(p) === key) ?? null;
}

/*
 * What each card button does. Cards carry ids only; every handler works out the option or fix from a fresh check,
 * so neither a forged card nor an old one can choose what gets changed (DV-1).
 */
export const cardHandlers = {
  option: async (tokenDoc, ref) => {
    if (!tokenDoc || !ref) throw new Error("this card is out of date");
    if (!tokenDoc.isOwner) return ui.notifications.warn(L("warn.notOwner", { name: tokenDoc.name }));
    const opt = checkToken(tokenDoc).result.options.find(o => sameOption(o, ref));
    if (!opt) throw new Error("this card is out of date");
    const done = await doOption(tokenDoc, opt);
    if (done && isActiveGM()) tokenLater(tokenDoc);
    return done;
  },
  override: async tokenDoc => {
    if (!gmOnly()) return null;
    if (!tokenDoc) throw new Error("this card is out of date");
    if (cfg.overrideMode === "scene") await setSceneOverride(tokenDoc.parent, true);
    else await setOverride(tokenDoc);
    return runScene(tokenDoc.parent, { manual: true });
  },
  clearOverride: async tokenDoc => {
    if (!gmOnly()) return null;
    if (!tokenDoc) throw new Error("this card is out of date");
    await clearOverride(tokenDoc);
    return runScene(tokenDoc.parent, { manual: true });
  },
  sceneOverride: async scene => {
    if (!gmOnly()) return null;
    if (!scene) throw new Error("this report is out of date");
    await setSceneOverride(scene, !sceneOverridden(scene));
    return runScene(scene, { manual: true });
  },
  recheck: async (tokenDoc, message) => {
    if (!gmOnly()) return null;
    return runScene(tokenDoc?.parent ?? game.scenes.get(message.getFlag(MODULE_ID, "sceneId")) ?? canvas.scene, { manual: true });
  },
  fixScene: async scene => {
    if (!gmOnly()) return null;
    if (!scene) throw new Error("this report is out of date");
    await scene.update({ "environment.globalLight.enabled": true });
    log().info("global illumination on", { scene: scene.name });
    return runScene(scene, { manual: true });
  },
  giveBack: async (light, message) => {
    if (!gmOnly()) return null;
    const out = await giveBack(light);
    if (!out.ok) return ui.notifications.warn(L(`drop.refused.${out.reason}`, { name: out.tokenDoc?.name ?? "" }));
    if (message) await settleDropped(message, L("drop.givenBack", { name: out.tokenDoc.name }));
    return out;
  },
  putOut: async (light, message) => {
    if (!gmOnly()) return null;
    if (!await putOut(light)) return ui.notifications.warn(L("drop.refused.gone"));
    if (message) await settleDropped(message, L("drop.wentOut"));
    return true;
  },
  fix: async (tokenDoc, ref) => {
    if (!gmOnly()) return null;
    const p = freshProblem(tokenDoc, ref);
    if (!p) throw new Error("this report is out of date");
    ui.notifications.info(await applyFix(tokenDoc, p.fix));
    return runScene(tokenDoc.parent, { manual: true });
  },
  fixAll: async (scene, tokenUuids) => {
    if (!gmOnly()) return null;
    if (!scene) throw new Error("this report is out of date");
    const worldDone = new Set();   // a world-wide fix (setting-sync) runs once per press, not once per token (DV-7)
    for (const uuid of tokenUuids) {
      const tokenDoc = typeof uuid === "string" ? await fromUuid(uuid) : null;
      if (!tokenDoc?.actor || tokenDoc.parent !== scene) continue;
      for (const p of checkToken(tokenDoc).result.problems) {
        if (!p.fix) continue;
        if (MANUAL_ONLY.has(p.fix.type)) {
          if (worldDone.has(p.fix.type)) continue;
          worldDone.add(p.fix.type);
        }
        try { await applyFix(tokenDoc, p.fix); } catch (err) { log().error(`fix ${p.code} failed`, err, { token: tokenDoc.name }); }
      }
    }
    return runScene(scene, { manual: true });
  }
};

export { hasOverride };
