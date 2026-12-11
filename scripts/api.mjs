import { log } from "./diag.mjs";
import { checkToken, runScene, runToken } from "./check.mjs";
import { lightItem, extinguish, setOverride, clearOverride, setSceneOverride, sceneOverridden, applyFix } from "./actions.mjs";

/* The module's public API: game.modules.get("dark-vision-check").api. */

const docOf = token => token?.document ?? token ?? null;

export const api = {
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
    controlled: (canvas?.tokens?.controlled ?? []).map(t => ({ name: t.name, id: t.id }))
  })
};
