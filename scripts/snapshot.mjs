import { MODULE_ID, cfg } from "./settings.mjs";
import { SENSES, senseChanges } from "./rules.mjs";

/* Reads Foundry documents into the plain objects rules.mjs works on. */

export const FLAG_LIT = "lit";
export const FLAG_OVERRIDE = "override";
export const FLAG_SCENE = "sceneOverride";

/** Feet to the scene's distance units. dnd5e metric scenes use 1.5 m per 5 ft. */
export function unitScale(scene) {
  const units = String(scene?.grid?.units ?? "ft").trim().toLowerCase();
  return /^(m|meter|meters|metre|metres)$/.test(units) ? 0.3 : 1;
}

export function syncOn() {
  try { return !!game.settings.get("dnd5e", "senseVisionSync"); } catch (err) { return true; }
}

function speciesOf(actor) {
  const race = actor.system?.details?.race;
  const item = (race && typeof race === "object" && race.system) ? race : actor.items.find(i => i.type === "race");
  if (!item) return null;
  return { id: item.id, name: item.name, identifier: item.system?.identifier, darkvision: item.system?.senses?.ranges?.darkvision ?? null };
}

function castable(item) {
  if (item.type !== "spell") return undefined;
  const sys = item.system;
  if (!sys.level) return true;
  if (sys.canPrepare === false) return true;
  return (Number(sys.prepared) || 0) > 0;
}

function itemSnap(item) {
  const sys = item.system ?? {};
  return {
    id: item.id, name: item.name, identifier: sys.identifier, type: item.type, subtype: sys.type?.value,
    quantity: sys.quantity ?? 1, equipped: sys.equipped, attunement: sys.attunement, attuned: !!sys.attuned,
    castable: castable(item),
    effects: item.effects.map(e => ({ id: e.id, name: e.name, disabled: !!e.disabled, suppressed: !!e.isSuppressed, senses: senseChanges(e) }))
      .filter(e => Object.keys(e.senses).length)
  };
}

/** Highest spell slot level the actor has a slot left in. Pact Magic slots count at their level. 0 = none. */
export function spellSlot(actor) {
  let best = 0;
  for (const [key, slot] of Object.entries(actor.system?.spells ?? {})) {
    if (!((Number(slot?.value) || 0) > 0)) continue;
    const m = /^spell(\d)$/.exec(key);
    const level = m ? Number(m[1]) : (Number(slot?.level) || 0);
    best = Math.max(best, level);
  }
  return best;
}

/** Is the token's spot lit, and how dark is it there. Needs the scene on this browser's canvas for the light test. */
export function environment(tokenDoc) {
  const scene = tokenDoc.parent;
  const env = scene?.environment ?? {};
  let darkness = Number(env.darknessLevel) || 0;
  let inLight = null;
  let magicDark = false;
  const onCanvas = !!(scene?.isView && canvas?.ready && tokenDoc.object);
  if (onCanvas) {
    // Where the token ends up. On Foundry v14 the document's x, y and elevation follow the move animation for a
    // moment; _source holds the saved position. A check right after a long move would otherwise test a spot on the way.
    const at = tokenDoc._source ?? tokenDoc;
    const c = tokenDoc.object.getCenterPoint({ x: at.x, y: at.y });
    const point = { x: c.x, y: c.y, elevation: Number(at.elevation) || 0 };
    const Global = foundry.canvas?.sources?.GlobalLightSource;
    darkness = canvas.effects.getDarknessLevel(point);
    inLight = canvas.effects.testInsideLight(point, { condition: s => !(Global && s instanceof Global) });
    // A darkness source (the Darkness spell, or the GM's magical darkness) at the token's spot.
    // dnd5e's own Darkness spell, cast: only its area on the map (a Region), no darkness source.
    magicDark = canvas.effects.testInsideDarkness?.(point) === true || inCastDarkness(scene, point);
  }
  const gl = env.globalLight ?? {};
  const globalLit = !!gl.enabled && darkness >= (gl.darkness?.min ?? 0) && darkness <= (gl.darkness?.max ?? 1);
  // Daylight: at a low darkness level anyone can see by the rules, whatever the scene's lighting setup is.
  const daylight = darkness <= (Number(cfg.daylightBelow) || 0);
  const ownLight = (Number(tokenDoc.light?.dim) || 0) > 0 || (Number(tokenDoc.light?.bright) || 0) > 0;
  const lit = globalLit || daylight || inLight === true || ownLight;
  return { dark: !lit, lit, darkness, globalLit, daylight, inLight, ownLight, magicDark, known: onCanvas };
}

/**
 * Is this Region the area of a cast Darkness spell? dnd5e 6.1.2 (module/canvas/template-placement.mjs) draws a cast
 * spell's area as a Region named "<spell name> [<user>]" with the spell in flags.dnd5e.item, and makes no darkness.
 * The spell is found by its identifier "darkness"; when it is gone (a deleted scroll or spell), by the Region's name.
 */
export function isCastDarkness(region) {
  const uuid = region?.flags?.dnd5e?.item;
  if (!uuid) return false;
  let item = null;
  try { item = fromUuidSync(uuid, { strict: false }); } catch { item = null; }
  if (item) return (item.system?.identifier || String(item.name ?? "").toLowerCase()) === "darkness";
  return /^Darkness \[/.test(region.name ?? "");
}

/**
 * Is a point (pixels, elevation in grid units) inside a cast Darkness's 15-ft sphere on this scene? Its circle shapes
 * hold the centre and radius in pixels. dnd5e sets no height on the area, so with no finite bottom it counts at
 * every elevation. Read only; the area is never changed.
 */
export function inCastDarkness(scene, point) {
  const perPx = (Number(scene?.grid?.distance) || 5) / (Number(scene?.grid?.size) || 100);
  for (const r of scene?.regions ?? []) {
    if (!isCastDarkness(r)) continue;
    const bottom = Number(r.elevation?.bottom);
    const dz = Number.isFinite(bottom) ? (Number(point.elevation) || 0) - bottom : 0;
    for (const sh of r.shapes ?? []) {
      if (sh.type !== "circle") continue;
      if (Math.hypot((point.x - sh.x) * perPx, (point.y - sh.y) * perPx, dz) <= (Number(sh.radius) || 0) * perPx) return true;
    }
  }
  return false;
}

/** A daylight scene with Global Illumination off: by the rules everyone sees, but Foundry shows players black. */
export function sceneUnlit(scene) {
  const env = scene?.environment ?? {};
  const darkness = Number(env.darknessLevel) || 0;
  return darkness <= (Number(cfg.daylightBelow) || 0) && !env.globalLight?.enabled && !!scene?.tokenVision;
}

/** Is the scene dark as a whole: darker than daylight and not lit by Global Illumination. Spots in light do not count. */
export function sceneDark(scene) {
  const env = scene?.environment ?? {};
  const darkness = Number(env.darknessLevel) || 0;
  if (darkness <= (Number(cfg.daylightBelow) || 0)) return false;
  const gl = env.globalLight ?? {};
  return !(gl.enabled && darkness >= (gl.darkness?.min ?? 0) && darkness <= (gl.darkness?.max ?? 1));
}

export function snapshot(tokenDoc) {
  const actor = tokenDoc.actor;
  const attrs = actor.system?.attributes ?? {};
  const ranges = attrs.senses?.ranges ?? {};
  const source = actor._source?.system?.attributes?.senses?.ranges ?? {};
  const detection = {};
  for (const [id, d] of Object.entries(tokenDoc.detectionModes ?? {})) {
    // v14 keys the modes by id; older data is a list of { id, enabled, range }.
    detection[d?.id ?? id] = { enabled: d?.enabled !== false, range: d?.range === null ? Infinity : (Number(d?.range) || 0) };
  }
  return {
    name: tokenDoc.name || actor.name,
    isCharacter: actor.type === "character",
    species: speciesOf(actor),
    senses: Object.fromEntries(SENSES.map(k => [k, Number(ranges[k]) || 0])),
    sourceSenses: Object.fromEntries(SENSES.map(k => [k, source[k] ?? null])),
    attunement: { value: attrs.attunement?.value ?? 0, max: attrs.attunement?.max ?? 3 },
    sync: syncOn(),
    spellSlot: spellSlot(actor),
    token: {
      sightEnabled: !!tokenDoc.sight?.enabled,
      // dnd5e copies sense ranges onto the token as they are, so the two are compared as plain numbers.
      sightRange: tokenDoc.sight?.range === null ? Infinity : (Number(tokenDoc.sight?.range) || 0),
      detection,
      lit: tokenDoc.getFlag(MODULE_ID, FLAG_LIT) ?? null,
      override: tokenDoc.getFlag(MODULE_ID, FLAG_OVERRIDE) ?? null
    },
    items: actor.items.map(itemSnap),
    actorEffects: actor.effects.map(e => ({
      id: e.id, name: e.name, disabled: !!e.disabled, senses: senseChanges(e), override: !!e.getFlag(MODULE_ID, FLAG_OVERRIDE)
    })).filter(e => e.override || Object.keys(e.senses).length),
    env: environment(tokenDoc)
  };
}

/** Does the scope setting cover this token. */
export function inScope(tokenDoc, scope = cfg.scope) {
  const actor = tokenDoc?.actor;
  if (!actor) return false;
  if (scope === "all") return true;
  if (!actor.hasPlayerOwner) return false;
  return scope === "pc" ? actor.type === "character" : true;
}
