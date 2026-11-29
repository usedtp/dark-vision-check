import assert from "node:assert/strict";

/* A small mocked Foundry: enough for actions.mjs and the auto-fix path in check.mjs. */
const logged = [];
const fakeLogger = {
  debug() {}, info: (m, d) => logged.push(["info", m, d]), warn: (m, d) => logged.push(["warn", m, d]),
  error: (m, e, d) => logged.push(["error", m, e, d]), unclear() {}, report: async () => "logged",
  async guard(label, fn) { try { return await fn(); } catch (err) { this.error(`${label} failed`, err); return undefined; } },
  openReport() {}
};
const settings = { "dark-vision-check": { daylightBelow: 0.25, scope: "all", fixMode: "auto", lightUpkeep: false, overrideMode: "range", overrideRange: 60, tremorCounts: false, notifyPlayers: true }, dnd5e: { senseVisionSync: true } };
const setPath = (obj, path, value) => { const k = path.split("."); let o = obj; while (k.length > 1) { const p = k.shift(); o = (o[p] ??= {}); } o[k[0]] = value; };
const merge = (obj, changes) => { for (const [k, v] of Object.entries(changes)) setPath(obj, k, v); };
const messages = [];

globalThis.game = {
  modules: { get: id => (id === "usedtp-logger" ? { api: { register: () => fakeLogger } } : null) },
  settings: { get: (ns, key) => settings[ns][key], set: async (ns, key, v) => { settings[ns][key] = v; } },
  i18n: { localize: k => k, format: (k, d) => `${k} ${JSON.stringify(d)}` },
  user: { isGM: true, id: "gm" }, users: Object.assign([{ id: "gm", isGM: true }], { activeGM: { id: "gm" } }),
  time: { worldTime: 1000 },
  messages: { find: fn => messages.find(fn) ?? null, filter: fn => messages.filter(fn) }
};
globalThis.ui = { notifications: { warn() {}, info() {}, error() {} } };
globalThis.foundry = { utils: { deepClone: o => structuredClone(o) } };
globalThis.Hooks = { on() {}, once() {} };
globalThis.ChatMessage = { create: async data => { const m = { ...data, id: `m${messages.length}`, getFlag: (ns, k) => data.flags?.[ns]?.[k], delete: async () => { messages.splice(messages.indexOf(m), 1); } }; messages.push(m); return m; } };

function makeItem(data) {
  const item = { id: data.id, name: data.name, type: data.type ?? "loot", img: "x.webp", system: { quantity: 1, ...data.system }, effects: Object.assign([], { get: () => null }), created: [] };
  item.effects.map = fn => [].map(fn);
  item.update = async changes => merge(item, changes);
  item.createEmbeddedDocuments = async (type, docs) => { item.created.push(...docs); return docs; };
  return item;
}
function makeToken({ items = [], senses = {}, source = {} } = {}) {
  const list = items.map(makeItem);
  const effects = [];
  const actor = {
    name: "Test Hero", type: "character", hasPlayerOwner: true,
    system: { attributes: { senses: { ranges: { darkvision: 0, ...senses } }, attunement: { value: 0, max: 3 } }, details: {} },
    _source: { system: { attributes: { senses: { ranges: { ...source } } } } },
    items: Object.assign(list, { get: id => list.find(i => i.id === id) ?? null }),
    effects: Object.assign(effects, { get: id => effects.find(e => e.id === id) ?? null }),
    update: async changes => merge(actor, changes),
    createEmbeddedDocuments: async (type, docs) => {
      for (const d of docs) {
        const e = { id: `e${effects.length}`, ...d, getFlag: (ns, k) => d.flags?.[ns]?.[k], delete: async () => { effects.splice(effects.indexOf(e), 1); }, update: async c => merge(e, c) };
        effects.push(e);
      }
      return docs;
    }
  };
  const flags = {};
  const token = {
    uuid: "Scene.s.Token.t", id: "t", name: "Test Hero", actor, isLinked: true, isOwner: true, elevation: 0,
    parent: { id: "s", name: "Test Scene", grid: { units: "ft" }, environment: { darknessLevel: 1, globalLight: { enabled: false } }, isView: false, getFlag: () => undefined, tokens: [] },
    light: { bright: 0, dim: 0, angle: 360 }, sight: { enabled: true, range: 0, visionMode: "basic" }, detectionModes: {},
    getFlag: (ns, k) => flags[k], unsetFlag: async (ns, k) => { delete flags[k]; },
    update: async changes => {
      for (const [k, v] of Object.entries(changes)) {
        if (k.startsWith("flags.dark-vision-check.")) flags[k.split(".").pop()] = v;
        else if (k === "light") { Object.assign(token.light, v); Object.assign(token._source.light, v); }
        else { setPath(token, k, v); setPath(token._source, k, v); }
      }
    }
  };
  token._source = { light: { ...token.light }, sight: { ...token.sight } };
  token.parent.tokens = [token];
  return token;
}

const { lightItem, extinguish, setOverride, clearOverride, applyFix, doOption } = await import("../scripts/actions.mjs");
const { checkToken, runToken } = await import("../scripts/check.mjs");
const { findPrompt } = await import("../scripts/cards.mjs");
let n = 0;

// Lighting a torch with upkeep off: light on, nothing used up, no burn timer.
{
  const token = makeToken({ items: [{ id: "torch", name: "Torch", system: { quantity: 2, identifier: "torch" } }] });
  const opt = checkToken(token).result.options[0];
  await lightItem(token, opt);
  assert.deepEqual(token.light, { bright: 20, dim: 40, angle: 360 });
  assert.equal(token.actor.items.get("torch").system.quantity, 2);
  assert.equal(token.getFlag("dark-vision-check", "lit").burn, null);
  assert.equal(checkToken(token).result.dark, false, "own light counts as lit");
  await extinguish(token);
  assert.deepEqual(token.light, { bright: 0, dim: 0, angle: 360 });
  assert.equal(token.getFlag("dark-vision-check", "lit"), undefined);
  n += 6;
}

// Upkeep on: a torch is used up and gets a 1 hour timer; a lamp burns a flask of Oil for 6 hours.
{
  settings["dark-vision-check"].lightUpkeep = true;
  const token = makeToken({ items: [
    { id: "torch", name: "Torch", system: { quantity: 2, identifier: "torch" } },
    { id: "lamp", name: "Lamp", system: { identifier: "lamp" } },
    { id: "oil", name: "Oil", system: { quantity: 1, identifier: "oil" } }
  ] });
  const opts = checkToken(token).result.options;
  await lightItem(token, opts.find(o => o.key === "torch"));
  assert.equal(token.actor.items.get("torch").system.quantity, 1);
  assert.equal(token.getFlag("dark-vision-check", "lit").burn, 3600);
  await extinguish(token);
  await lightItem(token, opts.find(o => o.key === "lamp"));
  assert.equal(token.actor.items.get("oil").system.quantity, 0);
  assert.deepEqual(token.light, { bright: 15, dim: 45, angle: 360 });
  assert.equal(token.getFlag("dark-vision-check", "lit").burn, 21600);
  const blocked = checkToken(token).result.options.find(o => o.key === "lamp");
  assert.equal(blocked.blocked, "no-oil");
  assert.equal(await doOption(token, blocked), null, "a blocked option does nothing");
  settings["dark-vision-check"].lightUpkeep = false;
  n += 7;
}

// DM override: an effect that upgrades Darkvision, token vision on; clearing restores the token.
{
  const token = makeToken();
  token.sight.enabled = false; token._source.sight.enabled = false;
  assert.equal(await setOverride(token, { mode: "range", range: 60 }), 60);
  const effect = token.actor.effects[0];
  assert.deepEqual(effect.system.changes, [{ key: "system.attributes.senses.ranges.darkvision", value: 60, type: "upgrade", phase: "initial", priority: null }]);
  assert.equal(token.sight.enabled, true);
  assert.equal(token.getFlag("dark-vision-check", "override").prev.enabled, false);
  assert.equal(await clearOverride(token), true);
  assert.equal(token.actor.effects.length, 0);
  assert.equal(token.sight.enabled, false);
  n += 6;
}

// Fixes write the right field.
{
  const token = makeToken({ senses: { darkvision: 30 }, source: { darkvision: 30 } });
  await applyFix(token, { type: "actor-sense-clear", sense: "darkvision" });
  assert.equal(token.actor.system.attributes.senses.ranges.darkvision, null);
  await applyFix(token, { type: "token-detection", mode: "feelTremor", range: 60 });
  assert.deepEqual(token.detectionModes.feelTremor, { enabled: true, range: 60 });
  await assert.rejects(() => applyFix(token, { type: "nope" }), /unknown fix/);
  n += 3;
}

// Auto-fix: a token with vision off is fixed, a prompt goes out, and a failing fix reaches the logger.
{
  const token = makeToken();
  token.sight.enabled = false;
  const row = await runToken(token);
  assert.equal(token.sight.enabled, true, "vision switched on by auto-fix");
  assert.equal(row.fixed.length, 1);
  assert.ok(findPrompt(token.uuid), "prompt posted for a token that cannot see");
  assert.ok(messages.some(m => m.getFlag("dark-vision-check", "kind") === "report"), "report posted after a fix");

  const bad = makeToken();
  bad.uuid = "Scene.s.Token.bad"; bad.sight.enabled = false;
  bad.update = async () => { throw new Error("boom"); };
  await runToken(bad);
  const err = logged.find(l => l[0] === "error" && l[1] === "auto-fix sight-disabled failed");
  assert.ok(err, "the failure reached usedtp Logger");
  assert.equal(err[2].message, "boom");
  n += 6;
}

// Daylight: at darkness 0 a human with nothing can see and is not prompted, whatever Global Illumination says.
{
  const { sceneUnlit } = await import("../scripts/snapshot.mjs");
  const token = makeToken();
  token.uuid = "Scene.s.Token.day";
  token.parent.environment.darknessLevel = 0;
  token.parent.tokenVision = true;
  const r = checkToken(token).result;
  assert.equal(r.dark, false, "darkness 0 is daylight");
  assert.equal(r.canSee, true);
  assert.equal(r.needsPrompt, false);
  await runToken(token);
  assert.equal(findPrompt(token.uuid), null, "no prompt in daylight");
  assert.equal(sceneUnlit(token.parent), true, "daylight scene with Global Illumination off is noted for the GM");
  token.parent.environment.darknessLevel = 0.25;
  assert.equal(checkToken(token).result.dark, false, "at the threshold is still daylight");
  token.parent.environment.darknessLevel = 0.3;
  assert.equal(checkToken(token).result.needsPrompt, true, "above the threshold is dark");
  assert.equal(sceneUnlit(token.parent), false);
  n += 8;
}

// Foundry v14: a moving token's x and y follow the animation. The light test uses where it ends up (_source).
{
  const { environment } = await import("../scripts/snapshot.mjs");
  const token = makeToken();
  token.parent.isView = true;
  token.parent.environment.darknessLevel = 1;
  token.x = 100; token.y = 0; token.elevation = 0;           // drawn partway, inside the lit area
  Object.assign(token._source, { x: 500, y: 0, elevation: 0 }); // saved end of the move, in the dark
  token.object = { getCenterPoint: p => ({ x: p.x + 50, y: p.y + 50 }) };
  const tested = [];
  globalThis.canvas = { ready: true, effects: { getDarknessLevel: () => 1, testInsideLight: p => { tested.push(p.x); return p.x < 300; } } };
  const env = environment(token);
  assert.deepEqual(tested, [550], "light tested at the saved position");
  assert.equal(env.inLight, false);
  assert.equal(env.dark, true, "dark at the end of the move");
  delete globalThis.canvas;
  n += 3;
}

console.log(`actions: ${n} checks passed`);
