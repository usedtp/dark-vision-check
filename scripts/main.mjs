import { MODULE_ID, TITLE, registerSettings, cfg } from "./settings.mjs";
import { log } from "./diag.mjs";
import { registerChecks } from "./check.mjs";
import { onHook } from "./copy.mjs";
import { api } from "./api.mjs";
import { suite } from "./selftest.mjs";

Hooks.once("init", () => {
  registerSettings();
  game.modules.get(MODULE_ID).api = api;
  registerChecks();
});

Hooks.once("ready", () => {
  log().info("ready", { gm: game.user.isGM, scope: cfg.scope, fixMode: cfg.fixMode, overrideMode: cfg.overrideMode });
  try {
    (game.modules.get("usedtp-logger")?.api ?? globalThis.UsedtpLogger)?.selfTest?.register(MODULE_ID, suite, { title: TITLE });
  } catch (err) {
    log().error("self-test register failed", err);
  }
});

// GM button in the Token controls.
onHook("getSceneControlButtons", controls => {
  try {
    const tools = controls?.tokens?.tools;
    if (!tools || !game.user.isGM) return;
    tools.dvcCheck = {
      name: "dvcCheck", title: "DVC.control.check", icon: "fa-solid fa-eye-low-vision",
      order: Object.keys(tools).length, button: true, visible: true,
      onChange: () => log().guard("scene check", () => api.check())
    };
  } catch (err) {
    log().error("scene control failed", err);
  }
});
