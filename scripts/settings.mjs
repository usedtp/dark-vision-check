export const MODULE_ID = "dark-vision-check";
export const TITLE = "Dark Vision Check";

const S = key => `DVC.settings.${key}`;

export function registerSettings() {
  const reg = (key, data) => game.settings.register(MODULE_ID, key, {
    name: `${S(key)}.name`, hint: `${S(key)}.hint`, scope: "world", config: true, ...data
  });
  const choices = (key, values) => Object.fromEntries(values.map(v => [v, `${S(key)}.${v}`]));

  reg("scope", { type: String, default: "owned", choices: choices("scope", ["pc", "owned", "all"]) });
  reg("autoScene", { type: Boolean, default: true });
  reg("darkSummary", { type: Boolean, default: true });
  reg("autoMove", { type: Boolean, default: true });
  reg("daylightBelow", { type: Number, default: 0.25, range: { min: 0, max: 1, step: 0.05 } });
  reg("fixMode", { type: String, default: "auto", choices: choices("fixMode", ["auto", "button", "report"]) });
  reg("lightUpkeep", { type: Boolean, default: false });
  reg("dropLights", { type: Boolean, default: true });
  reg("overrideMode", { type: String, default: "range", choices: choices("overrideMode", ["range", "full", "scene"]) });
  reg("overrideRange", { type: Number, default: 60 });
  reg("tremorCounts", { type: Boolean, default: false });
  reg("notifyPlayers", { type: Boolean, default: true });
}

export const cfg = new Proxy({}, {
  get(target, key) {
    try { return game.settings.get(MODULE_ID, key); } catch (err) { return undefined; }
  }
});
