import { MODULE_ID, TITLE, registerSettings, cfg } from "./settings.mjs";
import { log, recentTrace } from "./diag.mjs";
import { checkToken, runScene, runToken, registerChecks } from "./check.mjs";
import { lightItem, extinguish, setOverride, clearOverride, setSceneOverride, sceneOverridden, applyFix } from "./actions.mjs";
import { suite } from "./selftest.mjs";

const docOf = token => token?.document ?? token ?? null;

const api = {
  /** GM: check the scene and post the report. */
  check: (scene = canvas?.scene) => runScene(scene, { manual: true }),
  /** The verdict for one token, without changing anything. */
  evaluate: token => checkToken(docOf(token)).result,
  checkToken: token => runToken(docOf(token), { manual: true }),
  /** GM: let a token see. opts: { mode: "range" | "full", range }. Defaults come from the settings. */
  override: (token, opts) => setOverride(docOf(token), opts),
  clearOverride: token => clearOverride(docOf(token)),
  sceneOverride: (on = !sceneOverridden(canvas.scene), scene = canvas.scene) => setSceneOverride(scene, on),
  light: (token, option) => lightItem(docOf(token), option),
  extinguish: token => extinguish(docOf(token)),
  fix: (token, fix) => applyFix(docOf(token), fix),
  report: (category = "error") => log().openReport(category, {
    scene: canvas?.scene?.name ?? null,
    controlled: (canvas?.tokens?.controlled ?? []).map(t => ({ name: t.name, id: t.id })),
    trace: recentTrace()
  })
};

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
Hooks.on("getSceneControlButtons", controls => {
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
