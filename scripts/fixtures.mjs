import { MODULE_ID } from "./settings.mjs";
import { snapshot } from "./snapshot.mjs";

/*
 * Real Foundry and dnd5e data for the Node tests (testing review fix 8). The live self-test captures its test
 * actors and tokens here and saves them to Data/usedtp-logs/dark-vision-check/fixtures.json; copied into
 * tests/fixtures/, tests/fixtures.test.mjs builds documents from them and checks snapshot.mjs reads them the same
 * way it did in Foundry.
 */

export const FIXTURE_DIR = `usedtp-logs/${MODULE_ID}`;
export const FIXTURE_FILE = "fixtures.json";

/** Item fields snapshot.mjs reads, some of them worked out by dnd5e rather than stored. */
const ITEM_FIELDS = ["identifier", "type", "quantity", "equipped", "attunement", "attuned", "level", "prepared", "canPrepare"];

const plain = v => (v === undefined ? null : JSON.parse(JSON.stringify(v, keepInfinity)));
/** JSON has no Infinity (a sight or detection range with no limit); it is written as the string "Infinity". */
export const keepInfinity = (k, v) => (v === Infinity ? "Infinity" : v);
export const readInfinity = (k, v) => (v === "Infinity" ? Infinity : v);

/** One token: its actor's stored data, the derived data snapshot.mjs reads, the token's data and the live snapshot. */
export function captureToken(tokenDoc) {
  const actor = tokenDoc.actor;
  const source = actor.toObject();
  delete source.ownership;   // user ids, of no use to a test
  const race = actor.system?.details?.race;
  const items = {};
  for (const item of actor.items) {
    const system = {};
    for (const k of ITEM_FIELDS) if (item.system?.[k] !== undefined) system[k] = plain(item.system[k]);
    items[item.id] = { system, suppressed: Object.fromEntries(item.effects.map(e => [e.id, !!e.isSuppressed])) };
  }
  const token = tokenDoc.toObject();
  return {
    actor: {
      source,
      derived: {
        senses: plain(actor.system?.attributes?.senses),
        attunement: plain(actor.system?.attributes?.attunement),
        spells: plain(actor.system?.spells),
        raceId: race && typeof race === "object" ? race.id ?? null : race ?? null,
        items
      }
    },
    token: { name: token.name, light: token.light, sight: token.sight, detectionModes: token.detectionModes, flags: token.flags },
    snapshot: plain(snapshot(tokenDoc))
  };
}

/** Everything the self-test captured, with the Foundry, dnd5e and module versions it came from. */
export function fixtureData(tokens, extra = {}) {
  return {
    module: MODULE_ID,
    version: game.modules.get(MODULE_ID)?.version ?? null,
    foundry: game.version ?? null,
    system: { id: game.system?.id ?? null, version: game.system?.version ?? null },
    tokens: Object.fromEntries(Object.entries(tokens).map(([name, tok]) => [name, captureToken(tok)])),
    ...extra
  };
}

/** Save the fixtures to Data/usedtp-logs/dark-vision-check/fixtures.json. Returns the path. Throws when Foundry refuses. */
export async function saveFixtures(data) {
  const FP = foundry.applications.apps.FilePicker.implementation ?? foundry.applications.apps.FilePicker;
  let path = "";
  for (const part of FIXTURE_DIR.split("/")) {
    path = path ? `${path}/${part}` : part;
    try { await FP.createDirectory("data", path, {}); } catch { /* already there */ }
  }
  const file = new File([JSON.stringify(data, keepInfinity, 1)], FIXTURE_FILE, { type: "application/json" });
  const res = await FP.upload("data", FIXTURE_DIR, file, {}, { notify: false });
  if (res === false) throw new Error(`Foundry refused to save ${FIXTURE_DIR}/${FIXTURE_FILE}`);
  return `${FIXTURE_DIR}/${FIXTURE_FILE}`;
}
