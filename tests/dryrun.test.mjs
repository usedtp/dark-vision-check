// usedtp Logger's dry run loads a branch copy next to the installed one: only one copy may act at a time (DV-5).
import { test } from "node:test";
import assert from "node:assert/strict";
import { cpSync, mkdtempSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { setup } from "./helpers/env.mjs";

test("acting(): the installed copy acts, a dry-run copy takes over, then hands back", async () => {
  const installed = await import("../scripts/copy.mjs?installed");
  const branch = await import("../scripts/copy.mjs?branch");
  assert.equal(installed.acting(), true);
  const stop = branch.startDryRun();
  assert.equal(installed.acting(), false);
  assert.equal(branch.acting(), true);
  assert.throws(() => installed.startDryRun(), /another Dark Vision Check dry run/);
  stop();
  assert.equal(installed.acting(), true);
  assert.equal(branch.acting(), false, "a dry-run copy stays quiet after its run");
  delete globalThis.darkVisionCheckDryRun;
});

test("dryRunSetup: the branch copy's hooks and api act during the run, the installed copy's after", async () => {
  const env = setup();
  globalThis.canvas = {};
  globalThis.game.modules.get = (orig => id => (id === "dark-vision-check" ? (globalThis.dvcModule ??= { id, active: true }) : orig(id)))(game.modules.get);
  (await import("../scripts/settings.mjs")).registerSettings();
  await import("../scripts/main.mjs");
  Hooks.callAll("init");
  const mod = game.modules.get("dark-vision-check");
  const installedApi = mod.api;
  assert.ok(installedApi, "installed api set at init");

  const dir = mkdtempSync(join(tmpdir(), "dvc-branch-"));
  const realSet = globalThis.setTimeout;
  try {
    cpSync(new URL("../scripts/", import.meta.url), dir, { recursive: true });
    const p = join(dir, "check.mjs");
    const src = readFileSync(p, "utf8");
    const from = "function tokenLater(tokenDoc) {";
    assert.ok(src.includes(from));
    writeFileSync(p, src.replace(from, `${from}\n  globalThis.branchRuns++;`));
    globalThis.branchRuns = 0;
    const branch = await import(pathToFileURL(join(dir, "selftest.mjs")).href);

    let scheduled = 0;
    globalThis.setTimeout = () => { scheduled++; return 0; };
    const token = env.token();
    const run = await branch.dryRunSetup();
    assert.equal(typeof run.suite, "function");
    assert.equal(run.title, "Dark Vision Check");
    assert.notEqual(mod.api, installedApi, "the suite uses the branch api");

    Hooks.callAll("createToken", token);
    assert.equal(globalThis.branchRuns, 1, "branch copy acted");
    assert.equal(scheduled, 1, "only one copy scheduled a check");

    await run.cleanup();
    assert.equal(mod.api, installedApi);
    globalThis.branchRuns = 0;
    scheduled = 0;
    Hooks.callAll("createToken", token);
    assert.equal(globalThis.branchRuns, 0, "the branch stays quiet after its run");
    assert.equal(scheduled, 1, "installed copy scheduled the check");
  } finally {
    globalThis.setTimeout = realSet;
    rmSync(dir, { recursive: true, force: true });
    delete globalThis.branchRuns;
    delete globalThis.dvcModule;
  }
});
