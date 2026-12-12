// Fixtures: the live self-test saves real dnd5e data (scripts/fixtures.mjs); these tests read it back.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { setup } from "./helpers/env.mjs";

const env = setup();
const { fixtureData, saveFixtures, readInfinity, keepInfinity, FIXTURE_DIR, FIXTURE_FILE } = await import("../scripts/fixtures.mjs");
const { snapshot } = await import("../scripts/snapshot.mjs");
const { spellFor } = await import("../scripts/rules.mjs");

const FILE = new URL("./fixtures/dark-vision-check.json", import.meta.url);
const real = existsSync(FILE) ? JSON.parse(readFileSync(FILE, "utf8"), readInfinity) : null;

const viaJson = data => JSON.parse(JSON.stringify(data, keepInfinity), readInfinity);
/** What snapshot.mjs read, as JSON keeps it (no undefined fields), minus the light test and the world setting. */
const reading = snap => { const { env: _e, sync: _s, ...rest } = viaJson(snap); return rest; };

const goggles = () => ({
  _id: "gog", name: "Goggles of Night", type: "equipment", system: { identifier: "goggles-of-night", equipped: true },
  effects: [{ _id: "fx", name: "Goggles", disabled: false, system: { changes: [{ key: "system.attributes.senses.ranges.darkvision", mode: 4, value: "60" }] } }]
});

test("a capture rebuilt in Node reads the same as the token it came from", () => {
  // KIT-GAP: the kit's toObject() gives live data, not stored (_source), so stored and live senses agree here.
  const dwarf = { _id: "sp", name: "Dwarf", type: "race", system: { identifier: "dwarf", senses: { ranges: { darkvision: 120 } } } };
  const token = env.token({ items: [goggles(), dwarf], senses: { darkvision: 120 }, source: { darkvision: 120 } });
  token.actor.system.spells = { spell2: { value: 1, max: 2 }, pact: { value: 1, max: 1, level: 3 } };
  token.detectionModes = { seeAll: { enabled: true, range: null } };   // no limit: kept through JSON as Infinity
  const data = viaJson(fixtureData({ human: token }));
  assert.equal(data.tokens.human.snapshot.token.detection.seeAll.range, Infinity);
  const rebuilt = env.fromFixture(data.tokens.human);
  const read = reading(snapshot(rebuilt));
  assert.deepEqual([read.species?.darkvision, read.spellSlot], [120, 3], "species and pact slot came through");
  assert.deepEqual(read, reading(data.tokens.human.snapshot));
});

test("the capture records the Foundry, dnd5e and module versions and leaves out who owns the actor", () => {
  const data = fixtureData({ human: env.token({ owners: ["p1"] }) });
  assert.deepEqual([data.module, data.foundry, data.system], ["dark-vision-check", "14.370", { id: "dnd5e", version: "6.0.6" }]);
  assert.equal(data.tokens.human.actor.source.ownership, undefined);
});

test("fixtures are saved as JSON to Data/usedtp-logs/dark-vision-check/fixtures.json", async () => {
  const path = await saveFixtures({ tokens: { a: { range: Infinity } } });
  assert.equal(path, `${FIXTURE_DIR}/${FIXTURE_FILE}`);
  const up = env.uploads.at(-1);
  assert.deepEqual([up.dir, up.name, up.body.tokens.a.range], ["usedtp-logs/dark-vision-check", "fixtures.json", "Infinity"]);
});

// Real dnd5e data: tests/fixtures/dark-vision-check.json, copied from the live self-test's save.
test("real dnd5e data: every captured token reads the same in Node as it did in Foundry", { skip: !real && "no tests/fixtures/dark-vision-check.json yet" }, () => {
  for (const [name, entry] of Object.entries(real.tokens)) {
    assert.deepEqual(reading(snapshot(env.fromFixture(entry))), reading(entry.snapshot), name);
  }
});

test("real dnd5e data: the dwarf's species gives Darkvision 120 and the goggles give 60", { skip: !real && "no fixtures yet" }, () => {
  assert.equal(real.tokens.dwarf.snapshot.species.darkvision, 120);
  assert.equal(real.tokens.human.snapshot.senses.darkvision, 60);
});

test("real dnd5e data: the Light and Darkvision spells from the compendium are recognised", { skip: !real?.spellsPack && "no spells in the fixtures" }, () => {
  const keys = real.tokens.human.snapshot.items.filter(i => i.type === "spell").map(i => spellFor(i)?.key).sort();
  assert.deepEqual(keys, ["darkvision", "light"]);
});
