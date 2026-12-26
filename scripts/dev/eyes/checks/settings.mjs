// Settings: the window, its sections, search.
export const cases = [
  {
    name: "opens with its content, also the first time",
    fresh: true,
    async run(e, t) {
      const seen = await t.frames(`const d = document.querySelector('[role="dialog"]'); return d ? d.innerText.includes("Theme") : null;`, () => e.click("Settings"));
      t.ok(seen.length > 5, "Settings did not open");
      t.ok(seen.every(Boolean), `the section was missing in ${seen.filter((x) => !x).length} of ${seen.length} frames`);
      await e.key("escape");
      await t.until(() => e.js(`return !document.querySelector('[role="dialog"]')`), "Escape did not close Settings");
    },
  },
];
