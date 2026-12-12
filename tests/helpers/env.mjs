// Foundry globals for dark-vision-check Node tests: usedtp test kit v2 (installWorld from usedtp-logger/test-kit)
// plus this module's defaults and the few things the kit does not model yet (each marked KIT-GAP).
// Call setup() before importing anything from scripts/: modules read globals at import time.
// Documents are the kit's: create, update and delete fire Foundry's hooks and check permissions, so code under test
// runs its own hook handlers. setTimeout is faked for the whole file (env.tick moves it on), so a debounced check
// never fires on its own between tests.
import { mock } from "node:test";
import { installWorld, Actor, Scene, TokenDocument } from "usedtp-logger/test-kit";

export const MODULE_ID = "dark-vision-check";

const DEFAULTS = {
  daylightBelow: 0.25, scope: "all", fixMode: "auto", darkSummary: true, dropLights: true, lightUpkeep: false, overrideMode: "range",
  overrideRange: 60, tremorCounts: false, notifyPlayers: true, autoScene: true, autoMove: true
};

// KIT-GAP: Scene#isView, TokenDocument#isLinked and Actor#hasPlayerOwner are Foundry getters the kit lacks.
Object.defineProperty(Scene.prototype, "isView", { get() { return globalThis.game.scenes.viewed === this; }, configurable: true });
Object.defineProperty(TokenDocument.prototype, "isLinked", { get() { return !!this.actorLink; }, configurable: true });
Object.defineProperty(Actor.prototype, "hasPlayerOwner", {
  get() { return globalThis.game.users.contents.some(u => !u.isGM && this.testUserPermission(u, "OWNER")); }, configurable: true
});

let timersOn = false;

/**
 * @param {object} [o]
 * @param {object} [o.settings] dark-vision-check settings over the defaults
 * @param {Array} [o.users] default gm (GM) and p1 (player)
 * @param {string} [o.me] game.user id, default gm
 */
export function setup(o = {}) {
  const settings = { "dnd5e.senseVisionSync": true };
  for (const [k, v] of Object.entries({ ...DEFAULTS, ...o.settings })) settings[`${MODULE_ID}.${k}`] = v;
  const env = installWorld({
    users: o.users ?? [{ id: "gm", name: "GM", isGM: true }, { id: "p1", name: "Player 1" }],
    me: o.me ?? "gm",
    settings,
    modules: { [MODULE_ID]: { id: MODULE_ID, active: true, title: "Dark Vision Check" } }   // main.mjs puts its api here at init
  });
  if (!timersOn) { mock.timers.enable({ apis: ["setTimeout"] }); timersOn = true; }
  /** Move the fake clock on and let the checks it starts finish. */
  env.tick = async ms => { mock.timers.tick(ms); await env.settle(); };

  // KIT-GAP: game.users is not iterable in the kit; Foundry's collection is.
  game.users[Symbol.iterator] = () => game.users.contents[Symbol.iterator]();
  // KIT-GAP: game.time, and i18n.format that shows its data (the kit returns the key only).
  game.time = { worldTime: 1000 };
  game.i18n.format = (k, d) => `${k} ${JSON.stringify(d)}`;
  // The logger decides which scenes are self-test sandboxes. Its real check looks at the folder; so does this one.
  UsedtpLogger.selfTest.isSandbox = doc => doc?.folder?.name === "usedtp self-test" || doc?.parent?.folder?.name === "usedtp self-test";

  // KIT-GAP: _source. Foundry keeps the saved data apart from the live (derived, animated) values. Each actor and
  // token here gets a _source copy that its updates are written into, as Foundry does; tests may set it apart.
  const keep = doc => Object.defineProperty(doc, "_source", { value: doc.toObject(), writable: true, enumerable: false, configurable: true });
  const mirror = (doc, changes) => {
    if (!doc._source) return;
    const { _id, ...rest } = changes;
    foundry.utils.mergeObject(doc._source, foundry.utils.deepClone(rest), { performDeletions: true });
  };
  Hooks.on("updateActor", mirror);
  Hooks.on("updateToken", mirror);

  /** A scene, not on the canvas until env.onCanvas. Dark, no global light, token vision on. */
  const kitScene = env.scene;
  env.scene = (over = {}) => kitScene({
    name: "Test Scene", tokenVision: true, folder: null, active: false,
    environment: { darknessLevel: 1, globalLight: { enabled: false } }, ...over, view: false
  });

  /**
   * A linked token whose actor has items and effects, on its own scene unless scene is given.
   * items: item data ({ id, name, type, system, effects }); senses: the actor's derived sense ranges;
   * source: the stored ones (actor._source); owners: user ids with OWNER on the actor.
   */
  const kitToken = env.token;
  env.token = ({ items = [], senses = {}, source = {}, scene = null, id = undefined, owners = [] } = {}) => {
    const actor = env.actor({
      name: "Test Hero", type: "character", owners,
      items: items.map(d => ({ ...d, system: { quantity: 1, ...d.system } })),
      system: { attributes: { senses: { ranges: { darkvision: 0, ...senses } }, attunement: { value: 0, max: 3 } }, details: {} }
    });
    keep(actor);
    actor._source.system.attributes.senses.ranges = { ...source };
    const token = kitToken(scene ?? env.scene(), actor, {
      ...(id ? { _id: id } : {}), name: "Test Hero",
      light: { bright: 0, dim: 0, angle: 360 }, sight: { enabled: true, range: 0, visionMode: "basic" }, detectionModes: {}
    });
    keep(token);
    return token;
  };

  /**
   * A token and actor built from one captured entry of a fixtures file (scripts/fixtures.mjs captureToken), on its
   * own scene. Stored data comes from the capture; data dnd5e works out (senses, spell slots, species, prepared
   * spells, suppressed effects) is laid on top, as dnd5e would have.
   */
  env.fromFixture = ({ actor: { source, derived }, token: tok }) => {
    const items = (source.items ?? []).map(i => {
      const d = derived.items?.[i._id] ?? {};
      return { ...i, system: { ...i.system, ...d.system }, effects: (i.effects ?? []).map(e => ({ ...e, isSuppressed: !!d.suppressed?.[e._id] })) };
    });
    const system = foundry.utils.deepClone(source.system);
    system.attributes = { ...system.attributes, senses: derived.senses, attunement: derived.attunement };
    if (derived.spells) system.spells = derived.spells;
    const actor = env.actor({ name: source.name, type: source.type, items, effects: source.effects ?? [], flags: source.flags ?? {}, system });
    Object.defineProperty(actor, "_source", { value: foundry.utils.deepClone(source), writable: true, enumerable: false, configurable: true });
    if (derived.raceId) actor.system.details = { ...actor.system.details, race: actor.items.get(derived.raceId) ?? derived.raceId };
    const token = kitToken(env.scene(), actor, foundry.utils.deepClone(tok));
    keep(token);
    return token;
  };

  /** A chat card made through ChatMessage.create by a user (default the GM), so its hooks fire as in Foundry. */
  env.card = async (data, by = "gm") => {
    const me = game.user.id;
    env.setUser(by);
    try { return await ChatMessage.create(data); } finally { env.setUser(me); }
  };

  /**
   * Put a token's scene on this browser's canvas, so the light test runs. light / darkness: what the spot tests as
   * (true, false, or a function of the point). Returns the points tested.
   */
  env.onCanvas = (token, { light = false, darkness = false, level = 1 } = {}) => {
    const tested = [];
    const answer = (v, p) => (typeof v === "function" ? v(p) : v);
    const canvas = env.view(token.parent);
    // KIT-GAP: placeable getCenterPoint and canvas.effects (light and darkness tests) are not in the kit.
    const get = canvas.tokens.get;
    canvas.tokens.get = tid => {
      const p = get(tid);
      if (p) p.getCenterPoint ??= at => ({ x: at.x + 50, y: at.y + 50 });
      return p;
    };
    canvas.effects = {
      getDarknessLevel: () => level,
      testInsideLight: p => { tested.push(p); return answer(light, p); },
      testInsideDarkness: p => answer(darkness, p)
    };
    return tested;
  };
  /** No scene on the canvas: the light test cannot run. */
  env.offCanvas = () => {
    game.scenes.viewed = null;
    globalThis.canvas = { ready: false, scene: null, tokens: { placeables: [], controlled: [], get: () => undefined } };
  };

  return env;
}

/** Log entries the kit's logger stub recorded, for this module. */
export const logged = env => env.logged.filter(l => l.module === MODULE_ID);
