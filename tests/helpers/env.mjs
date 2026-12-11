// Foundry globals for dark-vision-check Node tests: the shared usedtp test kit (usedtp-logger/test-kit) plus what
// this module touches: chat cards, fromUuid, and tokens with an actor, items and effects on a scene.
// Call setup() before importing anything from scripts/: modules read globals at import time.
import { installFoundry } from "usedtp-logger/test-kit";

export const MODULE_ID = "dark-vision-check";

const DEFAULTS = {
  daylightBelow: 0.25, scope: "all", fixMode: "auto", lightUpkeep: false, overrideMode: "range",
  overrideRange: 60, tremorCounts: false, notifyPlayers: true, autoScene: true, autoMove: true
};

const setPath = (obj, path, value) => { const k = path.split("."); let o = obj; while (k.length > 1) { const p = k.shift(); o = (o[p] ??= {}); } o[k[0]] = value; };
const merge = (obj, changes) => { for (const [k, v] of Object.entries(changes)) setPath(obj, k, v); };

/** A list with the Collection calls the module uses (get by id). */
const coll = (list = []) => Object.assign(list, { get: id => list.find(x => x.id === id) ?? null });

/**
 * @param {object} [o]
 * @param {object} [o.settings] dark-vision-check settings over the defaults
 * @param {Array} [o.users] default gm (GM) and p1 (player)
 * @param {string} [o.me] game.user id, default gm
 */
export function setup(o = {}) {
  const settings = {};
  for (const [k, v] of Object.entries({ ...DEFAULTS, ...o.settings })) settings[`${MODULE_ID}.${k}`] = v;
  settings["dnd5e.senseVisionSync"] = true;
  const env = installFoundry({
    users: o.users ?? [{ id: "gm", name: "GM", isGM: true }, { id: "p1", name: "Player 1" }],
    me: o.me ?? "gm",
    settings
  });
  // usedtp Logger's global API as the module calls it: forModule (the template adapter) and the sandbox test.
  const loggerApi = game.modules.get("usedtp-logger").api;
  globalThis.UsedtpLogger = {
    forModule: (id, opts) => loggerApi.register(id, opts),
    selfTest: { isSandbox: doc => doc?.folder?.name === "usedtp self-test" || doc?.parent?.folder?.name === "usedtp self-test" }
  };
  game.users[Symbol.iterator] = () => game.users.contents[Symbol.iterator]();
  game.time = { worldTime: 1000 };
  game.i18n.format = (k, d) => `${k} ${JSON.stringify(d)}`;

  // Chat cards. author is the user who made the card; flags as in Foundry.
  const messages = [];
  env.messages = messages;
  let n = 0;
  env.message = (data, author = game.user) => {
    const m = {
      ...structuredClone(data), id: `m${n++}`, author,
      getFlag: (ns, k) => m.flags?.[ns]?.[k],
      delete: async () => { const i = messages.indexOf(m); if (i >= 0) { messages.splice(i, 1); Hooks.callAll("deleteChatMessage", m); } }
    };
    messages.push(m);
    Hooks.callAll("createChatMessage", m);
    return m;
  };
  game.messages = {
    find: fn => messages.find(fn) ?? null, filter: fn => messages.filter(fn), get: id => messages.find(m => m.id === id) ?? null,
    get contents() { return messages.slice(); }
  };
  globalThis.ChatMessage = { create: async data => env.message(data) };

  const uuids = new Map();
  globalThis.fromUuid = async uuid => uuids.get(uuid) ?? null;
  globalThis.fromUuidSync = uuid => uuids.get(uuid) ?? null;

  const scenes = coll([]);
  game.scenes = Object.assign(scenes, { viewed: null });
  /** A scene. Tokens made with env.token(scene) join scene.tokens. */
  env.scene = (over = {}) => {
    const scene = {
    id: `s${scenes.length}`, name: "Test Scene", grid: { units: "ft" }, isView: false, tokenVision: true, folder: null,
    environment: { darknessLevel: 1, globalLight: { enabled: false } },
    getFlag: () => undefined, update: async c => merge(scene, c),
    tokens: coll([]), ...over
    };
    scenes.push(scene);
    return scene;
  };

  let tokens = 0;
  /**
   * A linked token whose actor has items and effects.
   * items: [{ id, name, type, system }]; senses / source: actor sense ranges, derived and stored.
   */
  env.token = ({ items = [], senses = {}, source = {}, scene = null, id = null, owners = [] } = {}) => {
    const tid = id ?? `t${tokens++}`;
    const parent = scene ?? env.scene();
    const list = coll(items.map(makeItem));
    const effects = coll([]);
    const ownership = Object.fromEntries(owners.map(u => [u, 3]));
    const actor = {
      id: `a${tid}`, name: "Test Hero", type: "character", hasPlayerOwner: owners.length > 0, ownership,
      system: { attributes: { senses: { ranges: { darkvision: 0, ...senses } }, attunement: { value: 0, max: 3 } }, details: {} },
      _source: { system: { attributes: { senses: { ranges: { ...source } } } } },
      items: list, effects,
      testUserPermission: user => user?.isGM || ownership[user?.id] >= 3,
      get isOwner() { return this.testUserPermission(game.user); },
      getActiveTokens: () => [token],
      update: async changes => merge(actor, changes),
      createEmbeddedDocuments: async (type, docs) => {
        for (const d of docs) {
          const e = { id: `e${effects.length}`, ...d, getFlag: (ns, k) => d.flags?.[ns]?.[k], delete: async () => { effects.splice(effects.indexOf(e), 1); }, update: async c => merge(e, c) };
          effects.push(e);
        }
        return docs;
      }
    };
    for (const it of list) it.parent = actor;
    const flags = {};
    const token = {
      uuid: `Scene.${parent.id}.Token.${tid}`, id: tid, name: "Test Hero", actor, isLinked: true, elevation: 0, parent,
      get isOwner() { return actor.isOwner; },
      light: { bright: 0, dim: 0, angle: 360 }, sight: { enabled: true, range: 0, visionMode: "basic" }, detectionModes: {},
      getFlag: (ns, k) => flags[k], unsetFlag: async (ns, k) => { delete flags[k]; },
      update: async changes => {
        for (const [k, v] of Object.entries(changes)) {
          if (k.startsWith(`flags.${MODULE_ID}.`)) flags[k.split(".").pop()] = v;
          else if (k === "light") { Object.assign(token.light, v); Object.assign(token._source.light, v); }
          else { setPath(token, k, v); setPath(token._source, k, v); }
        }
      }
    };
    token._source = { light: { ...token.light }, sight: { ...token.sight } };
    parent.tokens.push(token);
    uuids.set(token.uuid, token);
    return token;
  };

  /**
   * Put a token's scene on this browser's canvas, so the light test runs. light / darkness: what the spot tests as
   * (true, false, or a function of the point). Returns the points tested.
   */
  env.onCanvas = (token, { light = false, darkness = false, level = 1 } = {}) => {
    const tested = [];
    token.parent.isView = true;
    token.object = { getCenterPoint: p => ({ x: p.x + 50, y: p.y + 50 }) };
    const answer = (v, p) => (typeof v === "function" ? v(p) : v);
    globalThis.canvas = {
      ready: true, scene: token.parent,
      effects: {
        getDarknessLevel: () => level,
        testInsideLight: p => { tested.push(p); return answer(light, p); },
        testInsideDarkness: p => answer(darkness, p)
      }
    };
    return tested;
  };

  return env;
}

function makeItem(data) {
  const effects = coll([]);
  const item = { id: data.id, name: data.name, type: data.type ?? "loot", img: "x.webp", system: { quantity: 1, ...data.system }, effects, created: [] };
  item.update = async changes => merge(item, changes);
  item.createEmbeddedDocuments = async (type, docs) => { item.created.push(...docs); return docs; };
  return item;
}

/** Log entries the kit's logger stub recorded, for this module. */
export const logged = env => env.logged.filter(l => l.module === MODULE_ID);
