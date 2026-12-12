/*
 * Live self-test step "devilsight" (1.8.3): a darkness source over a test Warlock, prompted without Devil's Sight,
 * sees with it. Kept in its own file so the live-only lines do not lower selftest.mjs coverage.
 */
export async function devilSightStep(t, { verdict, proto }) {
  await t.step("a Warlock with Devil's Sight sees inside a darkness source; without it, it is prompted", async () => {
    // A darkness source (negative light) over a test Warlock, as the Darkness spell or the GM's magical darkness makes one.
    const warlock = await t.actor({ name: "Test Warlock", type: "character", prototypeToken: { ...proto, disposition: 1 } });
    const tok = await t.token(warlock, { x: 500, y: 200 });
    const scene = tok.parent;
    const size = scene.grid.size;
    const [dark] = await scene.createEmbeddedDocuments("AmbientLight", [{ x: 500 + size / 2, y: 200 + size / 2, config: { negative: true, bright: 15, dim: 15 } }]);
    let feat = null;
    try {
      await t.waitFor(() => verdict(tok).magicDark, { timeout: 15000, message: "the Warlock's spot reads as magical Darkness" });
      t.ok(verdict(tok).needsPrompt, `no Devil's Sight: prompted (${JSON.stringify(verdict(tok).via)})`);
      let data = null;
      for (const pack of game.packs.filter(p => p.documentName === "Item" && p.metadata.packageName === "dnd5e")) {
        const entry = (await pack.getIndex()).find(e => /devil'?s sight/i.test(e.name));
        if (entry) { data = (await pack.getDocument(entry._id)).toObject(); break; }
      }
      [feat] = await warlock.createEmbeddedDocuments("Item", [data ?? { name: "Eldritch Invocation: Devil's Sight", type: "feat" }]);
      await t.waitFor(() => verdict(tok).canSee, { timeout: 15000, message: "the Warlock sees once it has Devil's Sight" });
      const r = verdict(tok);
      t.ok(r.via.some(v => v.sense === "devilsSight") && !r.needsPrompt,
        `Devil's Sight (${data ? `dnd5e's own item "${data.name}"` : "no dnd5e item found, a plain feature"}) sees, no prompt: ${JSON.stringify(r.via)}`);
    } finally {
      if (feat) await feat.delete();
      await dark.delete();
    }
  });
}
