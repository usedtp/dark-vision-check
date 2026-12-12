/*
 * Live self-test step "castdarkness" (1.9.0): dnd5e's own Darkness spell, cast over the test Dwarf, blocks its
 * Darkvision, and the Dwarf sees again once the spell's area is gone. dnd5e 6.1.2 makes only that area (a Region,
 * module/canvas/template-placement.mjs). Only the map click is replaced; dnd5e builds the area from the spell itself.
 */
export async function castDarknessStep(t, { verdict, dwarf, dwarfTok }) {
  await t.step("dnd5e's Darkness spell, cast over the Dwarf, blocks its Darkvision; it sees again when the area goes", async () => {
    const Placement = globalThis.dnd5e?.canvas?.TemplatePlacement;
    if (!Placement?.fromActivity) return t.notRun("dnd5e.canvas.TemplatePlacement not found");
    const [spell] = await t.items(dwarf, "dnd5e.spells24", ["Darkness"]);
    if (!spell) return t.notRun("no Darkness spell in dnd5e.spells24");
    const scene = dwarfTok.parent;
    const area = [...spell.system.activities].find(a => a.target?.template?.type);
    const c = dwarfTok.object.getCenterPoint({ x: dwarfTok.x, y: dwarfTok.y });
    let region = null;
    try {
      await t.waitFor(() => !verdict(dwarfTok).magicDark && verdict(dwarfTok).canSee, { timeout: 10000, message: "before: the Dwarf sees by Darkvision" });
      const place0 = Placement.place;
      Placement.place = async () => [{ type: "circle", x: c.x, y: c.y, radius: 15 * scene.grid.size / scene.grid.distance, rotation: 0 }];
      try { [region] = await Placement.fromActivity(area) ?? []; } finally { Placement.place = place0; }
      t.equal(region?.documentName, "Region", `the cast made a Region (flags ${JSON.stringify(region?.flags?.dnd5e ?? null)})`);
      await t.waitFor(() => verdict(dwarfTok).magicDark, { timeout: 10000, message: "the Dwarf's spot reads as magical Darkness" });
      t.ok(verdict(dwarfTok).needsPrompt, `inside the cast Darkness, Darkvision alone: prompted (${JSON.stringify(verdict(dwarfTok).via)})`);
      await region.delete();
      region = null;
      await t.waitFor(() => !verdict(dwarfTok).magicDark && verdict(dwarfTok).canSee, { timeout: 10000, message: "the Dwarf sees again" });
    } finally {
      if (region && scene.regions.get(region.id)) await region.delete();
      if (dwarf.items.get(spell.id)) await spell.delete();
    }
  });
}
