// Phone shell (components/phone): the four tabs, the pages the phone router pushes, an agent's
// screen with its menu, the new-agent sheet.
// Usage: node scripts/dev/shot.mjs phone --devices phone,small --schemes light,dark
//   [agents new agent menu neural projects project settings section history]
// History shows the machine's real past conversations: keep those shots private.
export default async ({ p, shot, sleep, go, tap, phone, args }) => {
  if (!phone) return;
  // The one-time usage-statistics toast would sit over the top of the first shots.
  await p.evaluate(() => localStorage.setItem("na-usage-notice", "1"));
  await p.reload();
  await sleep(2600);
  const want = (n) => args.length === 0 || args.includes(n);
  const back = async () => {
    await p.evaluate(() => history.back());
    await sleep(900);
  };
  // A row of a settings group (a project, "Files", a settings section).
  const row = (text) => p.getByRole("button", { name: new RegExp(text, "i") }).first();
  // An agent in the inbox (Fluid Goo's SessionList).
  const agent = (text) => (text ? p.locator(".fg-session-list__row").filter({ hasText: text }) : p.locator(".fg-session-list__row")).first();

  if (want("agents")) { await go("Agents"); await shot("01-agents"); }
  if (want("new")) {
    await go("Agents");
    await tap(p.getByRole("button", { name: "New agent" }).first());
    await sleep(1100);
    await shot("02-new-agent");
    await back();
  }
  if (want("agent") || want("menu")) {
    await go("Agents");
    for (const [n, name] of [["03-agent-working", "Migrate the checkout"], ["04-agent-needs-you", "Fix flaky auth"], ["05-agent-chat", "Rewrite the README"]]) {
      const r = agent(name);
      if (!(await r.count())) continue;
      await tap(r);
      await sleep(1700);
      if (want("agent")) await shot(n);
      if (want("menu") && n.startsWith("03")) {
        await tap(p.getByRole("button", { name: /^More for/ }).first());
        await sleep(900);
        await shot("03b-agent-menu");
        await back();
      }
      await back();
    }
  }
  if (want("neural")) { await go("Neural"); await shot("06-neural"); }
  if (want("projects") || want("project")) {
    await go("Projects");
    if (want("projects")) await shot("07-projects");
    if (want("project")) {
      const first = row("^(customer-portal|product-docs|api)");
      if (await first.count()) { await tap(first); await sleep(1300); await shot("08-project"); await back(); }
    }
  }
  if (want("settings") || want("section")) {
    await go("Settings");
    if (want("settings")) await shot("09-settings");
    if (want("section")) { await tap(row("^Appearance")); await sleep(1100); await shot("10-section"); await back(); }
  }
  if (want("history")) {
    await go("Settings");
    const history = row("^History");
    await history.evaluate((e) => e.scrollIntoView({ block: "center" }));
    await sleep(500);
    await tap(history);
    await sleep(1600);
    await shot("11-history-private");
  }
};
