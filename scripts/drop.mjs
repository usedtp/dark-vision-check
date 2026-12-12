import { MODULE_ID } from "./settings.mjs";
import { log } from "./diag.mjs";
import { dropsWhenUnconscious } from "./rules.mjs";
import { FLAG_LIT } from "./snapshot.mjs";
import { extinguish } from "./actions.mjs";

/*
 * PHB Unconscious: "you drop whatever you're holding." A creature that falls Unconscious while holding a light this
 * module lit drops it on its square, still burning: the light leaves the token and becomes a scene light there.
 * The GM can give it back or put it out from the card. Runs in the active GM's browser.
 */

export const FLAG_DROPPED = "dropped";

/** Is this effect the Unconscious condition, and in force. Foundry keeps statuses as a Set; plain data has an array. */
export const isUnconsciousEffect = effect => new Set(effect?.statuses ?? []).has("unconscious") && !effect.disabled && !effect.isSuppressed;

/** Is the actor Unconscious now. */
export const isUnconscious = actor => !!actor?.effects?.some?.(isUnconsciousEffect);

/** The actor's tokens on active or viewed scenes. A token's own (unlinked) actor matches only its token. */
export function tokensOf(actor) {
  if (!actor) return [];
  const out = [];
  for (const scene of game.scenes.filter(s => s.active || s.isView)) {
    for (const t of scene.tokens) if (t.actor && t.actor.uuid === actor.uuid) out.push(t);
  }
  return out;
}

/** The centre of a token's saved position, in scene pixels. */
function centre(tokenDoc) {
  const at = tokenDoc._source ?? tokenDoc;
  const size = tokenDoc.parent?.grid?.size ?? tokenDoc.parent?.dimensions?.size ?? 100;
  return { x: (Number(at.x) || 0) + (Number(at.width) || 1) * size / 2, y: (Number(at.y) || 0) + (Number(at.height) || 1) * size / 2 };
}

/**
 * Drop the token's lit light on its square. Returns the scene light made, or null when the token holds no light that
 * falls (nothing lit, a spell's light, a floating or weapon light).
 */
export async function dropLight(tokenDoc) {
  const lit = tokenDoc?.getFlag(MODULE_ID, FLAG_LIT);
  if (!dropsWhenUnconscious(lit)) return null;
  const at = tokenDoc._source ?? tokenDoc;
  const config = foundry.utils.deepClone(tokenDoc._source?.light ?? tokenDoc.light ?? {});
  const [light] = await tokenDoc.parent.createEmbeddedDocuments("AmbientLight", [{
    ...centre(tokenDoc), elevation: Number(at.elevation) || 0, rotation: Number(at.rotation) || 0, config,
    flags: { [MODULE_ID]: { [FLAG_DROPPED]: { key: lit.key, name: lit.name, itemId: lit.itemId ?? null, litAt: lit.litAt ?? 0, burn: lit.burn ?? null, tokenUuid: tokenDoc.uuid, by: tokenDoc.name } } }
  }]);
  await extinguish(tokenDoc, "dropped");
  log().info("light dropped", { token: tokenDoc.name, source: lit.name, light: light?.id });
  return light ?? null;
}

/** A scene light this module dropped, or null for any other light. */
export const droppedFlag = light => (light?.documentName === "AmbientLight" ? light.getFlag(MODULE_ID, FLAG_DROPPED) ?? null : null);

/**
 * GM: hand a dropped light back to the creature that dropped it, still burning for the time it has left.
 * Refused while the creature is Unconscious or already holds a light from this module.
 * Returns { ok, reason, tokenDoc }.
 */
export async function giveBack(light) {
  const d = droppedFlag(light);
  if (!d) return { ok: false, reason: "gone" };
  const tokenDoc = typeof d.tokenUuid === "string" ? await fromUuid(d.tokenUuid) : null;
  if (!tokenDoc?.actor) return { ok: false, reason: "noToken" };
  if (isUnconscious(tokenDoc.actor)) return { ok: false, reason: "unconscious", tokenDoc };
  if (tokenDoc.getFlag(MODULE_ID, FLAG_LIT)) return { ok: false, reason: "holding", tokenDoc };
  const src = tokenDoc._source?.light ?? {};
  const prev = { bright: src.bright ?? 0, dim: src.dim ?? 0, angle: src.angle ?? 360 };
  const config = foundry.utils.deepClone(light._source?.config ?? light.config ?? {});
  await tokenDoc.update({
    light: config,
    [`flags.${MODULE_ID}.${FLAG_LIT}`]: { key: d.key, name: d.name, prev, litAt: d.litAt ?? 0, burn: d.burn ?? null, itemId: d.itemId ?? null }
  });
  await light.delete();
  log().info("light given back", { token: tokenDoc.name, source: d.name });
  return { ok: true, tokenDoc };
}

/** GM: put a dropped light out. Only lights this module dropped. */
export async function putOut(light) {
  const d = droppedFlag(light);
  if (!d) return false;
  await light.delete();
  log().info("dropped light out", { source: d.name, by: d.by });
  return true;
}
