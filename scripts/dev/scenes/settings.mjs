// Settings: the section list (desktop: the dialog with its list; phones: the Settings tab), search,
// Agents, Profiles with the profile editor one level down, the MCP editor, Appearance with the AI
// light, the Discord card preview, and About.
// Usage: node scripts/dev/shot.mjs settings [--devices small,desk] [--schemes dark,light]
export default async ({ p, shot, sleep, go, tap, phone }) => {
  // The one-time usage notice would sit on top of the first shots.
  await p.evaluate(() => localStorage.setItem("na-usage-notice", "1"));
  await p.reload();
  await sleep(2200);
  await go("Settings");
  await p.mouse.move(phone ? 195 : 900, 450);
  await sleep(700);
  await shot("01-settings");
  // A section: a row of the Settings tab (phones) or of the dialog's list (desktop).
  const open = async (name) => {
    const row = phone
      ? p.locator(".na-set-root .fg-setting__label").filter({ hasText: new RegExp(`^${name}$`) }).first()
      : p.locator(".na-settings__nav .fg-nav__item").filter({ hasText: new RegExp(`^${name}$`) }).first();
    await row.evaluate((e) => e.scrollIntoView({ block: "center" }));
    await sleep(300);
    if (phone) await tap(row);
    else await row.click();
    await sleep(900);
  };
  // Something inside the section that is open (a row, a button).
  const press = async (name) => {
    const el = p.locator(phone ? ".fg-pane" : ".na-settings__main").last().getByText(name, { exact: true }).first();
    if (phone) await tap(el);
    else await el.click();
    await sleep(900);
  };
  // Phones: one page back (a section or its detail). Desktop: Escape leaves a detail page.
  const back = async () => {
    if (phone) await p.goBack();
    else await p.keyboard.press("Escape");
    await sleep(800);
  };
  // Search.
  const search = phone ? p.getByPlaceholder("Search settings").first() : p.locator(".na-settings__side input").first();
  await search.fill("discord");
  await sleep(500);
  await shot("02-search");
  await search.fill("");
  await sleep(400);

  await open("Agents");
  await shot("03-agents");
  if (phone) await back();
  await open("Profiles");
  await shot("04-profiles");
  await press("New profile");
  await shot("05-profile-new");
  await back();
  if (phone) await back();

  await open("MCP servers");
  await press("Add server");
  await shot("06-mcp-new");
  await back();
  if (phone) await back();

  await open("Appearance");
  await shot("07-appearance");
  await press("Background");
  await shot("07b-background");
  await back();
  if (phone) await back();

  // Discord: whatever is saved (set a custom card first with daemon.mjs req settings_set).
  await open("Discord");
  await sleep(1200);
  await shot("08-discord");
  if (phone) await back();

  await open("About and updates");
  await shot("09-about");
};
