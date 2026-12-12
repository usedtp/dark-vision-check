import { MODULE_ID, cfg } from "./settings.mjs";
import { log } from "./diag.mjs";
import { onHook } from "./copy.mjs";

/* Chat cards: the prompt a player gets, and the GM's report. Buttons are wired up in registerCards(). */

export const L = (key, data) => (data ? game.i18n.format(`DVC.${key}`, data) : game.i18n.localize(`DVC.${key}`));
export const esc = s => foundry.utils.escapeHTML(String(s ?? ""));

const gmIds = () => game.users.filter(u => u.isGM).map(u => u.id);
const flagOf = (message, key) => message.getFlag(MODULE_ID, key);

function recipients(tokenDoc) {
  const ids = new Set(gmIds());
  if (cfg.notifyPlayers && tokenDoc?.actor) {
    for (const u of game.users) if (!u.isGM && tokenDoc.actor?.testUserPermission(u, "OWNER")) ids.add(u.id);
  }
  return [...ids];
}

const btn = (action, label, { token = "", idx = "", icon = "", disabled = false, title = "" } = {}) =>
  `<button type="button" data-dvc="${action}" data-token="${esc(token)}" data-idx="${idx}"${disabled ? " disabled" : ""}${title ? ` title="${esc(title)}"` : ""}>${icon ? `<i class="${icon}"></i> ` : ""}${esc(label)}</button>`;

const reportRow = (token = "", messageNote = "") => `<div class="dvc-report">${esc(L("card.problem"))}
  ${btn("report-error", L("card.error"), { token })}${btn("report-unclear", L("card.unclear"), { token })}${messageNote}</div>`;

export function optionLabel(o) {
  const light = o.bright !== null && o.bright !== undefined ? L("opt.radius", { bright: o.bright, extra: o.extra }) : "";
  if (o.kind === "light-item") return L("opt.lightItem", { item: o.name, light });
  if (o.kind === "cast") return o.sense ? L("opt.castSense", { item: o.name, range: o.range }) : L("opt.castLight", { item: o.name, light });
  if (o.kind === "scroll") return o.sense ? L("opt.scrollSense", { item: o.name, range: o.range }) : L("opt.scrollLight", { item: o.name, light });
  const senses = Object.entries(o.senses ?? {}).map(([s, r]) => `${L(`sense.${s}`)} ${r}`).join(", ");
  return L(o.steps?.attune ? "opt.attune" : o.steps?.equip ? "opt.equip" : "opt.enable", { item: o.name, senses });
}

const OPTION_ICON = { "light-item": "fa-solid fa-fire", cast: "fa-solid fa-wand-sparkles", scroll: "fa-solid fa-scroll", "activate-item": "fa-solid fa-glasses" };

export function overrideLabel() {
  const mode = cfg.overrideMode;
  if (mode === "scene") return L("card.overrideScene");
  if (mode === "full") return L("card.overrideFull");
  return L("card.overrideRange", { range: cfg.overrideRange });
}

/** Who made a card. v14 names it author; older data used user. */
export const authorOf = message => message?.author ?? message?.user ?? null;

/** Only cards a GM made carry buttons. Any player can post a message with this module's flags (DV-1). */
export const trusted = message => !!authorOf(message)?.isGM;

/** Ids that pick an option out of a fresh check. Cards keep only these, never what the option does. */
export const optionRef = o => ({ kind: o.kind, itemId: o.itemId ?? null, effectId: o.effectId ?? null });
export const sameOption = (a, b) => !!a && !!b && a.kind === b.kind && (a.itemId ?? null) === (b.itemId ?? null) && (a.effectId ?? null) === (b.effectId ?? null);

/** A key that picks a problem out of a fresh check: its code and what the fix targets. */
export const problemKey = p => [p.code, p.fix?.itemId ?? p.fix?.effectId ?? p.fix?.mode ?? p.fix?.sense ?? ""].join(":");

/*
 * Open prompts by token: tokenUuid -> message id (DV-6). Hot hooks (token, actor, item and effect updates) look here
 * instead of scanning the whole chat log. Filled from the log once, then kept by the chat hooks and by postPrompt.
 */
const prompts = new Map();
let seeded = false;
const isPrompt = m => flagOf(m, "kind") === "prompt" && typeof flagOf(m, "tokenUuid") === "string" && trusted(m);

function seed() {
  if (seeded || !game.messages) return;
  seeded = true;
  for (const m of game.messages.contents ?? []) if (isPrompt(m)) prompts.set(flagOf(m, "tokenUuid"), m.id);
}

/** True when some token has a prompt open. Cheap: hot hooks call it before doing anything else. */
export function anyPrompt() {
  seed();
  return prompts.size > 0;
}

export function findPrompt(tokenUuid) {
  seed();
  const id = prompts.get(tokenUuid);
  if (!id) return null;
  const m = game.messages.get(id);
  if (m && isPrompt(m) && flagOf(m, "tokenUuid") === tokenUuid) return m;
  prompts.delete(tokenUuid);
  return null;
}

/** Delete a prompt card and drop it from the index. */
export async function closePrompt(message) {
  const uuid = flagOf(message, "tokenUuid");
  if (prompts.get(uuid) === message.id) prompts.delete(uuid);
  await message.delete();
}

/** The card a player gets when their token cannot see in the dark. */
export async function postPrompt(tokenDoc, result, sig) {
  const uuid = tokenDoc.uuid;
  const opts = result.options;
  const buttons = opts.map((o, i) => btn("option", optionLabel(o), {
    token: uuid, idx: i, icon: OPTION_ICON[o.kind], disabled: !!o.blocked, title: o.blocked ? L(`blocked.${o.blocked}`, { item: o.name }) : ""
  })).join("");
  const content = `<div class="dvc-card">
    <h3><i class="fa-solid fa-eye-slash"></i> ${esc(L("card.cannotSee", { name: result.name }))}</h3>
    <p>${esc(L("card.why"))}</p>
    ${result.tremorOnly ? `<p class="dvc-note">${esc(L("card.tremor", { range: result.senses.tremorsense }))}</p>` : ""}
    ${buttons ? `<div class="dvc-buttons">${buttons}</div>` : ""}
    ${result.usable.length ? "" : `<p class="dvc-note">${esc(L("card.nothing"))}</p>`}
    <div class="dvc-buttons dvc-gm">${btn("override", overrideLabel(), { token: uuid, icon: "fa-solid fa-eye" })}${btn("recheck", L("card.recheck"), { token: uuid, icon: "fa-solid fa-rotate" })}</div>
    ${reportRow(uuid)}
  </div>`;
  const message = await ChatMessage.create({
    content, speaker: { alias: L("title") }, whisper: recipients(tokenDoc),
    flags: { [MODULE_ID]: { kind: "prompt", tokenUuid: uuid, options: opts.map(optionRef), sig } }
  });
  if (message?.id) prompts.set(uuid, message.id);
  return message;
}

function sensesText(result) {
  const parts = Object.entries(result.senses).filter(([, r]) => r > 0).map(([s, r]) => `${L(`sense.${s}`)} ${r}`);
  for (const v of result.via ?? []) if (!(v.sense in result.senses)) parts.push(v.range ? `${L(`sense.${v.sense}`)} ${v.range}` : L(`sense.${v.sense}`));
  return parts.length ? parts.join(", ") : L("report.noSense");
}

function statusText(row) {
  const r = row.result;
  if (r.overridden) return L("report.overridden");
  if (!r.dark) return r.hasSense ? L("report.ok") : L("report.okLit");
  if (r.hasSense) return L("report.ok");
  return r.tremorOnly ? L("report.blindTremor") : L("report.blind");
}

/** The party summary at the top of a dark scene's report: who sees, who needs light, what light the party has. */
export function summaryHtml(summary) {
  if (!summary) return "";
  const list = parts => (parts.length ? parts.map(esc).join(", ") : esc(L("summary.none")));
  const see = summary.see.map(s => `${s.name} (${L(`sense.${s.sense}`)}${s.range ? ` ${s.range}` : ""})`);
  const need = summary.need.map(n => (n.tremorOnly ? `${n.name} (${L("summary.tremorOnly")})` : n.name));
  const carried = summary.carried.map(c => L(`summary.${c.quantity > 1 ? "light-items" : c.kind}`, { item: c.item, name: c.name, qty: c.quantity }));
  const lit = summary.lit.map(l => L("summary.litBy", { item: l.item, name: l.name }));
  const line = (key, parts, cls = "") => `<p${cls ? ` class="${cls}"` : ""}><b>${esc(L(`summary.${key}`))}:</b> ${list(parts)}</p>`;
  return `<div class="dvc-summary">
    ${line("see", see)}
    ${line("need", need, summary.need.length ? "dvc-need" : "")}
    ${line("carried", carried, summary.need.length && !summary.carried.length && !summary.lit.length ? "dvc-need" : "")}
    ${summary.lit.length ? line("lit", lit) : ""}
  </div>`;
}

/** The GM's report: one line per token, its problems, and the buttons to fix or override. summary: partySummary() on a dark scene. */
export async function postReport(scene, rows, { sceneOverride = false, unlit = false, summary = null } = {}) {
  const mode = cfg.fixMode;
  // In auto mode a world setting is never changed unseen, so setting-sync keeps its Fix button (DV-7).
  const canFix = p => !!p.fix && (mode === "button" || (mode === "auto" && p.fix.type === "setting-sync"));
  const body = rows.map((row, i) => {
    const r = row.result;
    const uuid = row.tokenDoc.uuid;
    const species = row.snap.species?.name ?? L("report.noSpecies");
    const where = !r.envKnown ? L("report.envUnknown") : r.magicDark ? L("report.magicDark") : r.dark ? L("report.dark") : L("report.lit");
    const cls = r.dark && !r.hasSense ? "dvc-bad" : (row.result.problems.length ? "dvc-warn" : "dvc-ok");
    const notes = [];
    for (const text of row.fixed ?? []) notes.push(`<li class="dvc-fixed"><i class="fa-solid fa-check"></i> ${esc(text)}</li>`);
    row.result.problems.forEach((p, j) => {
      const fixBtn = canFix(p) ? btn("fix", L("card.fix"), { token: uuid, idx: `${i}.${j}` }) : "";
      notes.push(`<li>${esc(L(`problem.${p.code}`, p.data))} ${fixBtn}</li>`);
    });
    if (r.shadowArts) notes.push(`<li class="dvc-note">${esc(L("report.shadowArts"))}</li>`);
    if (r.tremorOnly) notes.push(`<li class="dvc-note">${esc(L(r.tremorCounts ? "report.tremorCounts" : "report.tremorOnly", { range: r.senses.tremorsense }))}</li>`);
    // The DM override is for a token that cannot see in the dark by itself; one that already sees gets no button.
    const ovr = r.overridden ? btn("clear-override", L("card.clearOverride"), { token: uuid }) : r.hasSense ? "" : btn("override", overrideLabel(), { token: uuid });
    return `<tr class="${cls}"><td><b>${esc(r.name)}</b><br><span class="dvc-note">${esc(species)}</span></td>
      <td>${esc(sensesText(r))}</td><td>${esc(where)}</td><td>${esc(statusText(row))}</td></tr>
      <tr class="dvc-sub"><td colspan="4">${notes.length ? `<ul>${notes.join("")}</ul>` : ""}${ovr ? `<div class="dvc-buttons">${ovr}</div>` : ""}</td></tr>`;
  }).join("");
  const anyFix = mode === "button" && rows.some(row => row.result.problems.some(canFix));
  const content = `<div class="dvc-card dvc-reportcard">
    <h3><i class="fa-solid fa-eye-low-vision"></i> ${esc(L("report.title", { scene: scene.name }))}</h3>
    ${summaryHtml(summary)}
    ${sceneOverride ? `<p class="dvc-note">${esc(L("report.sceneOverrideOn"))}</p>` : ""}
    ${unlit ? `<p class="dvc-scene">${esc(L("report.sceneUnlit"))} ${btn("fix-scene", L("card.fixScene"), { icon: "fa-solid fa-sun" })}</p>` : ""}
    ${rows.length ? `<table><thead><tr><th>${esc(L("report.token"))}</th><th>${esc(L("report.senses"))}</th><th>${esc(L("report.here"))}</th><th>${esc(L("report.status"))}</th></tr></thead><tbody>${body}</tbody></table>` : `<p>${esc(L("report.none"))}</p>`}
    <div class="dvc-buttons">
      ${anyFix ? btn("fix-all", L("card.fixAll"), { icon: "fa-solid fa-screwdriver-wrench" }) : ""}
      ${btn("scene-override", sceneOverride ? L("card.sceneOff") : L("card.sceneOn"), { icon: "fa-solid fa-sun" })}
      ${btn("recheck", L("card.recheck"), { icon: "fa-solid fa-rotate" })}
    </div>
    ${reportRow()}
  </div>`;
  for (const old of game.messages.filter(m => flagOf(m, "kind") === "report" && flagOf(m, "sceneId") === scene.id && trusted(m))) await old.delete();
  return ChatMessage.create({
    content, speaker: { alias: L("title") }, whisper: gmIds(),
    flags: { [MODULE_ID]: { kind: "report", sceneId: scene.id, rows: rows.map(row => ({ tokenUuid: row.tokenDoc.uuid, problems: row.result.problems.map(problemKey) })) } }
  });
}

/**
 * The card when an Unconscious creature drops its light: whispered to the GM and the token's owners. Only the GM gets
 * the buttons: give it back, or put it out. The card names the scene light by uuid; the buttons act only on a light
 * this module dropped.
 */
export function postDropped(tokenDoc, light, item) {
  const content = `<div class="dvc-card">
    <h3><i class="fa-solid fa-fire"></i> ${esc(L("drop.title", { name: tokenDoc.name, item }))}</h3>
    <p>${esc(L("drop.body", { name: tokenDoc.name, item }))}</p>
    <div class="dvc-buttons dvc-gm">${btn("pickup", L("drop.giveBack", { name: tokenDoc.name }), { token: tokenDoc.uuid, icon: "fa-solid fa-hand" })}${btn("putout", L("drop.putOut"), { icon: "fa-solid fa-fire-extinguisher" })}</div>
    ${reportRow(tokenDoc.uuid)}
  </div>`;
  return ChatMessage.create({
    content, speaker: { alias: L("title") }, whisper: recipients(tokenDoc),
    flags: { [MODULE_ID]: { kind: "dropped", tokenUuid: tokenDoc.uuid, lightUuid: light.uuid } }
  });
}

/** Turn a dropped-light card into a plain line once its light is given back or put out, so no button is left. */
export function settleDropped(message, text) {
  return message.update({ content: `<div class="dvc-card"><p>${esc(text)}</p></div>`, [`flags.${MODULE_ID}.kind`]: "dropped-done" });
}

/** A one-line whisper, for a light that burned out. */
export function postNote(tokenDoc, text) {
  return ChatMessage.create({ content: `<div class="dvc-card"><p>${esc(text)}</p></div>`, speaker: { alias: L("title") }, whisper: recipients(tokenDoc), flags: { [MODULE_ID]: { kind: "note" } } });
}

/**
 * Wire the buttons on every card a GM made. handlers: { option, override, clearOverride, fix, fixAll, sceneOverride, recheck,
 * fixScene, giveBack, putOut }.
 * Handlers get ids from the card (an option ref, a problem key, token uuids) and work out what to do from a fresh check.
 */
export function registerCards(handlers) {
  onHook("createChatMessage", message => { if (isPrompt(message)) prompts.set(flagOf(message, "tokenUuid"), message.id); });
  onHook("deleteChatMessage", message => {
    const uuid = flagOf(message, "tokenUuid");
    if (uuid && prompts.get(uuid) === message.id) prompts.delete(uuid);
  });
  onHook("renderChatMessageHTML", (message, html) => {
    try {
      if (!flagOf(message, "kind") || !trusted(message)) return;
      if (!game.user.isGM) html.querySelectorAll(".dvc-gm").forEach(el => el.remove());
      html.querySelectorAll("[data-dvc]").forEach(el => el.addEventListener("click", ev => {
        ev.preventDefault();
        const { dvc: action, token, idx } = el.dataset;
        log().guard(`card ${action}`, async () => {
          const tokenDoc = token ? await fromUuid(token) : null;
          if (action === "report-error" || action === "report-unclear") {
            return log().openReport(action === "report-error" ? "error" : "unclear", {
              messageId: message.id, card: flagOf(message, "kind"), token: tokenDoc?.name ?? null,
              options: flagOf(message, "options") ?? undefined, rows: flagOf(message, "rows") ?? undefined
            });
          }
          if (action === "option") return handlers.option(tokenDoc, flagOf(message, "options")?.[Number(idx)], message);
          if (action === "override") return handlers.override(tokenDoc, message);
          if (action === "clear-override") return handlers.clearOverride(tokenDoc, message);
          if (action === "recheck") return handlers.recheck(tokenDoc, message);
          if (action === "scene-override") return handlers.sceneOverride(game.scenes.get(flagOf(message, "sceneId")), message);
          if (action === "fix-scene") return handlers.fixScene(game.scenes.get(flagOf(message, "sceneId")), message);
          if (action === "fix-all") return handlers.fixAll(game.scenes.get(flagOf(message, "sceneId")), (flagOf(message, "rows") ?? []).map(r => r?.tokenUuid), message);
          if (action === "pickup" || action === "putout") {
            const uuid = flagOf(message, "lightUuid");
            const light = typeof uuid === "string" ? await fromUuid(uuid) : null;
            return action === "pickup" ? handlers.giveBack(light, message) : handlers.putOut(light, message);
          }
          if (action === "fix") {
            const [i, j] = String(idx).split(".").map(Number);
            return handlers.fix(tokenDoc, flagOf(message, "rows")?.[i]?.problems?.[j], message);
          }
          return null;
        }, { action, token });
      }));
    } catch (err) {
      log().error("card render failed", err, { messageId: message?.id });
    }
  });
}
