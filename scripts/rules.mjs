/*
 * Rules data and the pure decision logic. No Foundry calls here, so Node tests can run it.
 * Sources: 2024 Player's Handbook (PHB) and 2024 Dungeon Master's Guide (DMG). All distances in feet.
 */

export const SENSES = ["darkvision", "blindsight", "tremorsense", "truesight"];

/** dnd5e 6.1 CONFIG.DND5E.senses: these two set the token's sight range, the others are detection modes. */
export const SIGHT_GRANTING = ["darkvision", "truesight"];
export const DETECTION_MODE = { blindsight: "blindsight", tremorsense: "feelTremor", truesight: "seeAll" };

/** PHB species traits. 0 = no Darkvision. */
export const SPECIES_DARKVISION = {
  aasimar: 60, dragonborn: 60, dwarf: 120, elf: 60, gnome: 60, goliath: 0, halfling: 0, human: 0, orc: 120, tiefling: 60
};

/** PHB Elven Lineage: Drow raises Darkvision to 120. */
export const LINEAGE_DARKVISION = { drow: 120 };

/** PHB Darkvision spell: 150 ft for 8 hours. */
export const DARKVISION_SPELL_RANGE = 150;

/**
 * Things that shed light. bright = Bright Light radius, extra = Dim Light beyond it.
 * fuel: "self" (one is used up), "oil" (one flask of Oil), null (no upkeep). burn = seconds of light.
 * magic: a magic item's light. The Darkness spell stops nonmagical light only.
 * held: carried in hand and keeps burning when dropped, so an Unconscious bearer drops it lit (PHB Unconscious).
 *   Not held here: the Driftglobe floats, and a glowing weapon's light depends on the weapon, so those stay put.
 * words must all appear in the item's name or identifier; none of `not` may.
 */
export const LIGHT_ITEMS = [
  { key: "lantern-of-revealing", magic: true, held: true, words: ["lantern", "revealing"], bright: 30, extra: 30, fuel: "oil", burn: 21600, src: "DMG" },
  { key: "lantern-hooded", held: true, words: ["lantern", "hooded"], bright: 30, extra: 30, fuel: "oil", burn: 21600, src: "PHB" },
  { key: "lantern-bullseye", held: true, words: ["lantern", "bullseye"], bright: 60, extra: 60, angle: 53, fuel: "oil", burn: 21600, src: "PHB" },
  { key: "lamp", held: true, words: ["lamp"], bright: 15, extra: 30, fuel: "oil", burn: 21600, src: "PHB" },
  { key: "torch", held: true, words: ["torch"], bright: 20, extra: 20, fuel: "self", burn: 3600, src: "PHB" },
  { key: "candle", held: true, words: ["candle"], not: ["invocation"], bright: 5, extra: 5, fuel: "self", burn: 3600, src: "PHB" },
  { key: "driftglobe", magic: true, words: ["driftglobe"], bright: 20, extra: 20, fuel: null, src: "DMG" },
  { key: "gem-of-brightness", magic: true, held: true, words: ["gem", "brightness"], bright: 30, extra: 30, fuel: null, src: "DMG" },
  { key: "flame-tongue", magic: true, words: ["flame", "tongue"], bright: 40, extra: 40, fuel: null, attune: true, src: "DMG" },
  { key: "sun-blade", magic: true, words: ["sun", "blade"], bright: 15, extra: 15, fuel: null, attune: true, src: "DMG" },
  { key: "moon-touched", magic: true, words: ["moon", "touched"], bright: 15, extra: 15, fuel: null, src: "DMG" },
  { key: "mace-of-disruption", magic: true, words: ["mace", "disruption"], bright: 20, extra: 20, fuel: null, attune: true, src: "DMG" }
];

/** PHB spells that make light. Matched on the spell's whole name. level: spell level. duration: seconds, null = until dispelled. */
export const LIGHT_SPELLS = {
  "light": { bright: 20, extra: 20, level: 0, duration: 3600 },
  "produce-flame": { bright: 20, extra: 20, level: 0, duration: 600 },
  "continual-flame": { bright: 20, extra: 20, level: 2, duration: null },
  "dancing-lights": { bright: 0, extra: 10, level: 0, duration: 60 },
  "daylight": { bright: 60, extra: 60, level: 3, duration: 3600 },
  "flame-blade": { bright: 10, extra: 10, level: 2, duration: 600 }
};

/** Spells that give a sense instead of light. */
export const SIGHT_SPELLS = { "darkvision": { sense: "darkvision", range: DARKVISION_SPELL_RANGE, level: 2 } };

/**
 * DMG items that give a sense while worn. Used when the item on the sheet has no effect set up.
 */
export const SENSE_ITEMS = [
  { key: "goggles-of-night", words: ["goggles", "night"], senses: { darkvision: 60 }, mode: "add", src: "DMG" },
  { key: "belt-of-dwarvenkind", words: ["belt", "dwarvenkind"], senses: { darkvision: 60 }, mode: "upgrade", src: "DMG" },
  // DMG 2024 Robe of Eyes: "You have Darkvision and Truesight, both with a range of 120 feet." (The 2014 robe had
  // Darkvision and saw Invisible creatures only; 1.9.1 moved it to the 2024 text.)
  { key: "robe-of-eyes", words: ["robe", "eyes"], senses: { darkvision: 120, truesight: 120 }, mode: "upgrade", attune: true, src: "DMG" },
  // PHB 2024 Eldritch Invocations (Warlock level 2+ and 15+). Devil's Sight sees normally in Darkness, magical or not,
  // within 120 ft; Foundry has no such sense, so the token gets Darkvision 120 and evaluate() lets it see in magical
  // Darkness too. "upgrade" never adds twice, so a sheet that already has the range is left as it is.
  { key: "devils-sight", words: ["devil", "sight"], senses: { darkvision: 120 }, mode: "upgrade", src: "PHB" },
  { key: "witch-sight", words: ["witch", "sight"], senses: { truesight: 30 }, mode: "upgrade", src: "PHB" }
];

/** PHB 2024 Warrior of Shadow (Monk level 3) Shadow Arts: sees within the Darkness it casts with this feature. */
export const SHADOW_ARTS = "shadow-arts";

export const slug = s => String(s ?? "").toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

function wordsOf(item) {
  return new Set(`${slug(item.name)}-${slug(item.identifier)}`.split("-").filter(Boolean));
}

function matchWords(table, item) {
  const have = wordsOf(item);
  return table.find(e => e.words.every(w => have.has(w)) && !(e.not ?? []).some(w => have.has(w))) ?? null;
}

export const lightItemFor = item => matchWords(LIGHT_ITEMS, item);
export const senseItemFor = item => matchWords(SENSE_ITEMS, item);

/** Which known spell a spell item or a spell scroll is, if any. */
export function spellFor(item) {
  const names = [slug(item.identifier), slug(item.name)];
  const all = { ...LIGHT_SPELLS, ...SIGHT_SPELLS };
  if (item.type === "spell") {
    const key = names.find(n => n in all);
    return key ? { key, ...all[key] } : null;
  }
  if (item.type !== "consumable") return null;
  const isScroll = item.subtype === "scroll" || names.some(n => n.split("-").includes("scroll"));
  if (!isScroll) return null;
  // Longest name first so "dancing-lights" is not read as "light".
  const key = Object.keys(all).sort((a, b) => b.length - a.length).find(k => names.some(n => `-${n}-`.includes(`-${k}-`)));
  return key ? { key, ...all[key] } : null;
}

const isOil = item => slug(item.identifier) === "oil" || ["oil", "oil-flask", "flask-of-oil"].includes(slug(item.name));

/** Sense ranges an Active Effect grants. Reads dnd5e 6.x `system.changes` and the older `changes`. */
export function senseChanges(effect) {
  const out = {};
  for (const c of effect?.system?.changes ?? effect?.changes ?? []) {
    const m = /^system\.attributes\.senses\.(?:ranges\.)?(darkvision|blindsight|tremorsense|truesight)$/.exec(c?.key ?? "");
    const v = Number(c?.value);
    if (m && v > 0) out[m[1]] = Math.max(out[m[1]] ?? 0, v);
  }
  return out;
}

/** Token light data for a source. Foundry's dim radius is the full radius, so it is bright + extra. */
export function lightData(src, scale = 1) {
  const r = n => Math.round(n * scale * 100) / 100;
  return { bright: r(src.bright), dim: r(src.bright + src.extra), angle: src.angle ?? 360 };
}

/** What the species should give, from the PHB table and any lineage on the sheet. null = species not in the PHB. */
export function expectedDarkvision(snap) {
  const sp = snap.species;
  if (!sp) return null;
  const key = [slug(sp.identifier), slug(sp.name)].find(k => k in SPECIES_DARKVISION);
  if (!key) return null;
  let range = SPECIES_DARKVISION[key];
  for (const it of snap.items ?? []) {
    const lin = LINEAGE_DARKVISION[slug(it.name)] ?? LINEAGE_DARKVISION[slug(it.identifier)];
    if (key === "elf" && lin) range = Math.max(range, lin);
  }
  return { key, base: SPECIES_DARKVISION[key], range };
}

/**
 * Decide whether a token can see in the dark, what is set up wrong, and what the player could do.
 *
 * snap: {
 *   name, isCharacter,
 *   species: { id, name, identifier, darkvision } | null,
 *   senses: { darkvision, blindsight, tremorsense, truesight }      derived ranges on the actor
 *   sourceSenses: same keys, the actor's own stored values (null = not set)
 *   attunement: { value, max },
 *   sync: boolean                                                    dnd5e "senseVisionSync" setting
 *   token: { sightEnabled, sightRange, detection: { id: { enabled, range } }, lit: {...}|null, override: {...}|null },
 *   items: [{ id, name, identifier, type, subtype, quantity, equipped, attunement, attuned, castable,
 *             effects: [{ id, name, disabled, suppressed, senses }] }],
 *   actorEffects: [{ id, name, disabled, senses, override }],
 *   spellSlot: highest spell slot level with a slot left (pact slots count), 0 = none
 *   env: { dark, lit, darkness, known, magicDark }                 magicDark: inside a darkness source (Darkness spell)
 * }
 * opts: { tremorCounts, upkeep }
 */
export function evaluate(snap, opts = {}) {
  // Tremorsense is not sight (PHB glossary). Foundry and dnd5e agree: it is a detection mode that outlines creatures
  // touching the ground and reveals no map. It only counts as seeing when the GM turns that setting on.
  const tremorCounts = opts.tremorCounts === true;
  const upkeep = !!opts.upkeep;
  const senses = Object.fromEntries(SENSES.map(k => [k, Number(snap.senses?.[k]) || 0]));
  const token = snap.token ?? {};
  const items = snap.items ?? [];
  const problems = [];
  const options = [];
  const add = (code, data = {}, fix = null) => problems.push({ code, data, fix });

  /* --- configuration --- */
  const expected = expectedDarkvision(snap);
  if (!snap.species && snap.isCharacter) add("no-species");
  if (expected) {
    const sp = snap.species;
    if ((Number(sp.darkvision) || 0) !== expected.base) {
      add("species-item-wrong", { species: sp.name, has: Number(sp.darkvision) || 0, want: expected.base },
        { type: "species-item", itemId: sp.id, value: expected.base || null });
    }
    if (senses.darkvision < expected.range) {
      const stored = snap.sourceSenses?.darkvision;
      const fix = (stored !== null && stored !== undefined) ? { type: "actor-sense-clear", sense: "darkvision" } : null;
      // With no stored value in the way, fixing the species item (above) is what restores the range.
      if (fix || (Number(sp.darkvision) || 0) === expected.base) {
        add("actor-below-species", { species: sp.name, has: senses.darkvision, want: expected.range }, fix);
      }
    }
  }

  for (const it of items) {
    const known = senseItemFor(it);
    if (!known) continue;
    if (!(it.effects ?? []).some(e => Object.keys(e.senses ?? {}).length)) {
      add("item-no-effect", { item: it.name, senses: known.senses }, { type: "item-effect", itemId: it.id, senses: known.senses, mode: known.mode, name: it.name });
      continue;
    }
    // An item whose effects give only some of its senses, such as a Robe of Eyes made for the 2014 rules (no Truesight).
    const missing = Object.fromEntries(Object.entries(known.senses).filter(([sense, range]) =>
      !(it.effects ?? []).some(e => e.disabled !== true && (Number(e.senses?.[sense]) || 0) >= range)));
    if (Object.keys(missing).length) {
      add("item-effect-short", { item: it.name, senses: Object.entries(missing).map(([k, v]) => `${k} ${v} ft`).join(", ") },
        { type: "item-effect", itemId: it.id, senses: missing, mode: "upgrade", name: it.name });
    }
  }
  for (const e of snap.actorEffects ?? []) {
    if (slug(e.name) === "darkvision" && e.senses?.darkvision && e.senses.darkvision < DARKVISION_SPELL_RANGE) {
      add("spell-effect-low", { has: e.senses.darkvision, want: DARKVISION_SPELL_RANGE }, { type: "effect-value", effectId: e.id, sense: "darkvision", value: DARKVISION_SPELL_RANGE });
    }
  }

  const sightRange = Math.max(...SIGHT_GRANTING.map(k => senses[k]));
  const anySense = SENSES.some(k => senses[k] > 0);
  if (snap.sync === false && anySense) add("sync-off", {}, { type: "setting-sync" });
  if (token.sightEnabled === false) add("sight-disabled", {}, { type: "token-sight-on" });
  if (sightRange > 0 && (Number(token.sightRange) || 0) < sightRange) {
    add("token-range-low", { has: Number(token.sightRange) || 0, want: sightRange }, { type: "token-sight-range", range: sightRange });
  }
  for (const [sense, mode] of Object.entries(DETECTION_MODE)) {
    if (!senses[sense]) continue;
    const d = token.detection?.[mode];
    if (!d || d.enabled === false || (Number(d.range) || 0) < senses[sense]) {
      add("detection-missing", { sense, has: Number(d?.range) || 0, want: senses[sense] }, { type: "token-detection", mode, range: senses[sense] });
    }
  }

  /* --- can it see in the dark --- */
  // PHB Darkness: Darkvision can't see through it and nonmagical light can't illuminate it.
  const magicDark = !!snap.env?.magicDark;
  const lit = token.lit ?? null;
  const ownMagicLight = !!lit && (!!lit.spell || !!LIGHT_ITEMS.find(l => l.key === lit.key)?.magic);
  const via = [];
  for (const k of ["darkvision", "blindsight", "truesight"]) if (senses[k] > 0 && !(magicDark && k === "darkvision")) via.push({ sense: k, range: senses[k] });
  // Devil's Sight works in magical Darkness and with no Darkvision on the sheet; Shadow Arts only in its own Darkness,
  // which the module cannot tell from anyone else's, so the report says so.
  const devilsSight = items.some(it => senseItemFor(it)?.key === "devils-sight");
  if (devilsSight && (magicDark || senses.darkvision <= 0)) via.push({ sense: "devilsSight", range: 120 });
  const shadowArts = magicDark && items.some(it => [slug(it.name), slug(it.identifier)].includes(SHADOW_ARTS));
  if (shadowArts) via.push({ sense: "shadowArts", range: 0 });
  if (senses.tremorsense > 0 && tremorCounts) via.push({ sense: "tremorsense", range: senses.tremorsense });
  const tremorOnly = senses.tremorsense > 0 && !["darkvision", "blindsight", "truesight"].some(k => senses[k] > 0);
  const overridden = (snap.actorEffects ?? []).some(e => e.override && !e.disabled);
  const hasSense = via.length > 0;

  /* --- what the player could do --- */
  const freeSlots = (snap.attunement?.max ?? 3) - (snap.attunement?.value ?? 0);
  for (const it of items) {
    for (const e of it.effects ?? []) {
      if (!Object.keys(e.senses ?? {}).length || !(e.disabled || e.suppressed)) continue;
      const needsAttune = it.attunement === "required" && !it.attuned;
      const steps = { equip: it.equipped === false, attune: needsAttune, enable: !!e.disabled };
      // DMG: attuning takes a Short Rest, so a card never attunes. The player attunes on a rest, then the option opens up.
      let blocked = needsAttune ? (freeSlots <= 0 ? "attunement-full" : "needs-attunement") : null;
      if (!blocked && magicDark && !senseWorksInMagicDark(e.senses)) blocked = "magic-darkness";
      options.push({ kind: "activate-item", itemId: it.id, effectId: e.id, name: it.name, senses: e.senses, steps, blocked });
    }
    const light = lightItemFor(it);
    if (light && it.type !== "spell" && !spellFor(it)) {
      let blocked = null;
      if ((it.quantity ?? 1) <= 0) blocked = "none-left";
      else if (light.attune && it.attunement === "required" && !it.attuned) blocked = "needs-attunement";
      else if (upkeep && light.fuel === "oil" && !items.some(o => isOil(o) && (o.quantity ?? 1) > 0)) blocked = "no-oil";
      else if (magicDark && !light.magic) blocked = "magic-darkness";
      options.push({ kind: "light-item", itemId: it.id, key: light.key, name: it.name, bright: light.bright, extra: light.extra, angle: light.angle ?? 360, fuel: light.fuel, burn: light.burn ?? null, blocked });
    }
    const spell = spellFor(it);
    if (spell) {
      const kind = it.type === "spell" ? "cast" : "scroll";
      let blocked = null;
      if (kind === "cast") {
        if (it.castable === false) blocked = "not-prepared";
        else if ((spell.level ?? 0) > 0 && (Number(snap.spellSlot) || 0) < spell.level) blocked = "no-slots";
      } else if ((it.quantity ?? 1) <= 0) blocked = "none-left";
      if (!blocked && magicDark && spell.sense === "darkvision") blocked = "magic-darkness";
      options.push({ kind, itemId: it.id, key: spell.key, name: it.name, bright: spell.bright ?? null, extra: spell.extra ?? null, sense: spell.sense ?? null, range: spell.range ?? null, blocked });
    }
  }

  const dark = magicDark ? !ownMagicLight : !!snap.env?.dark;
  const canSee = !dark || hasSense;
  return {
    name: snap.name,
    senses, expected, via, tremorOnly, tremorCounts, overridden, shadowArts,
    dark, lit: !dark && !!(snap.env?.lit || ownMagicLight), envKnown: snap.env?.known !== false, magicDark,
    hasSense, canSee,
    needsPrompt: dark && !hasSense,
    problems, options,
    usable: options.filter(o => !o.blocked)
  };
}

/** Does a set of senses still see inside magical Darkness: anything but Darkvision alone. */
const senseWorksInMagicDark = senses => Object.entries(senses ?? {}).some(([k, r]) => k !== "darkvision" && k !== "tremorsense" && r > 0);

/** The oil flask to burn for a lamp or lantern, if the actor has one. */
export const findOil = items => items.find(o => isOil(o) && (o.quantity ?? 1) > 0) ?? null;

/*
 * The party in the dark, for the GM report when a dark scene opens: who sees, who needs light, and the light the
 * party carries. entries: [{ name, result (evaluate()), items (snapshot items), lit (the token's lit flag or null) }].
 * Light counts when the character could light or cast it now; magical Darkness at the spot does not hide it, since
 * the party moves on. Pure: no Foundry objects.
 */
export function partySummary(entries) {
  const see = [], need = [], carried = [], lit = [];
  const counts = blocked => !blocked || blocked === "magic-darkness";
  for (const { name, result, items = [], lit: litNow = null } of entries) {
    if (result.hasSense) see.push({ name, sense: result.via[0].sense, range: result.via[0].range });
    else need.push({ name, tremorOnly: !!result.tremorOnly });
    if (litNow?.name) lit.push({ name, item: litNow.name });
    for (const o of result.options) {
      if (!counts(o.blocked)) continue;
      if (o.kind === "light-item") carried.push({ name, item: o.name, kind: o.kind, quantity: Number(items.find(i => i.id === o.itemId)?.quantity ?? 1) || 1 });
      else if ((o.kind === "cast" || o.kind === "scroll") && !o.sense) carried.push({ name, item: o.name, kind: o.kind, quantity: 1 });
    }
  }
  return { see, need, carried, lit };
}

/**
 * PHB Unconscious: "you drop whatever you're holding". Does a module light on a token (its `lit` flag) fall to the
 * ground: a held light item (torch, candle, lamp, lantern, Gem of Brightness), never a spell's light.
 */
export function dropsWhenUnconscious(lit) {
  if (!lit || lit.spell) return false;
  return !!LIGHT_ITEMS.find(l => l.key === lit.key)?.held;
}

/** A short stable key for a result, used to avoid posting the same prompt twice. */
export function signature(result) {
  return JSON.stringify([result.needsPrompt, result.options.map(o => [o.kind, o.itemId, o.blocked])]);
}
