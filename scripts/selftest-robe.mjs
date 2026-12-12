/*
 * Live self-test step "robe" (1.9.1): dnd5e's 2024 Robe of Eyes, worn and attuned, ends up giving Darkvision and
 * Truesight 120 ft, the 2024 DMG text. If the compendium item lacks a sense, the check must say so and its fix must
 * add it. Kept in its own file so the live-only lines do not lower selftest.mjs coverage.
 */
export async function robeStep(t, { verdict, applyFix, human, humanTok }) {
  await t.step("a worn 2024 Robe of Eyes ends with Darkvision and Truesight 120 ft, fixed by the check if dnd5e's item lacks one", async () => {
    const robe = await t.find2024("Item", "Robe of Eyes");
    if (!robe) return t.notRun("no Robe of Eyes in dnd5e's 2024 compendiums");
    const data = robe.toObject();
    const [worn] = await human.createEmbeddedDocuments("Item", [{ ...data, system: { ...data.system, equipped: true, attuned: true } }]);
    try {
      const itemProblems = () => verdict(humanTok).problems.filter(x => x.data?.item === worn.name);
      const before = itemProblems();
      for (const p of before.filter(x => x.code === "item-no-effect" || x.code === "item-effect-short")) await applyFix(humanTok, p.fix);
      const ranges = () => human.system.attributes.senses?.ranges ?? {};
      await t.waitFor(() => (ranges().darkvision ?? 0) >= 120 && (ranges().truesight ?? 0) >= 120,
        { timeout: 15000, message: `Darkvision and Truesight 120 on the wearer (now ${JSON.stringify(ranges())}; check first found ${JSON.stringify(before.map(x => x.code))})` });
      t.ok((ranges().truesight ?? 0) >= 120, `Truesight 120 ft from the robe: ${JSON.stringify(ranges())}`);
      t.ok((ranges().darkvision ?? 0) >= 120, `Darkvision 120 ft from the robe: ${JSON.stringify(ranges())}`);
      const after = itemProblems().map(x => x.code);
      t.ok(!after.includes("item-effect-short") && !after.includes("item-no-effect"), `nothing missing on the robe after the check: ${JSON.stringify(after)}`);
    } finally { await worn.delete(); }
  });
}
