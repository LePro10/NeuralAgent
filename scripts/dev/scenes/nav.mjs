// Navigation chrome: Settings (with Remote access and MCP servers inside; phones: the Settings
// tab, there is no More page any more), and on desktop the sidebar: open, its foot (account,
// version or Update button), hidden (the toolbar keeps the toggle) and in a narrow window.
// Usage: node scripts/dev/shot.mjs nav [--hash "&update=0.3.1"]
export default async ({ p, shot, sleep, go, more, tap, phone }) => {
  await sleep(2200);
  // With a fake update (--hash "&update=…") the update dialog opens once by itself.
  const dialog = p.getByRole("dialog").first();
  if (await dialog.waitFor({ timeout: 4000 }).then(() => true, () => false)) {
    await p.keyboard.press("Escape");
    await sleep(600);
  }
  if (phone) {
    await go("Agents");
    await shot("01-tabs");
    await go("Settings");
    await sleep(500);
    await shot("02-settings");
    await p.mouse.move(195, 500);
    await p.mouse.wheel(0, 900);
    await sleep(600);
    await shot("03-settings-end");
    // Remote access is the computer's row at the top of Settings now.
    await go("Settings");
    await tap(p.locator(".na-set-root .fg-setting__label").first());
    await sleep(1300);
    await shot("04-remote");
    await more("MCP servers");
    await shot("05-mcp");
    return;
  }
  await go("Agents");
  await p.mouse.move(900, 450, { steps: 4 });
  await sleep(500);
  await shot("01-open");
  const side = await p.locator("[data-tour=sidebar]").boundingBox();
  const size = p.viewportSize();
  await shot("01-open-side", { clip: { x: 0, y: 0, width: Math.round(side.x + side.width + 24), height: size.height } });
  await shot("01-open-foot", { clip: { x: 0, y: size.height - 200, width: Math.round(side.x + side.width + 24), height: 200 } });
  // Hidden: the toolbar keeps the toggle, the page takes the room.
  await p.getByRole("button", { name: "Hide sidebar" }).click();
  await sleep(900);
  await shot("02-hidden");
  await p.getByRole("button", { name: "Show sidebar" }).click();
  await sleep(900);
  // A narrow window (below 1100 px) starts with the sidebar tucked away; picking a row hides it again.
  await p.setViewportSize({ width: 960, height: size.height });
  await sleep(900);
  await shot("03-narrow");
  await p.getByRole("button", { name: "Show sidebar" }).click();
  await sleep(900);
  await shot("03-narrow-open");
  await go("Usage");
  await shot("03-narrow-picked");
  await p.setViewportSize(size);
  await sleep(900);
  await more("Settings");
  await p.mouse.move(900, 450);
  await sleep(500);
  await shot("04-settings");
  for (const [name, file] of [["Remote access", "05-remote"], ["MCP servers", "06-mcp"]]) {
    // Settings is a dialog now: close it, so the sidebar's foot can be clicked again.
    await p.keyboard.press("Escape");
    await sleep(600);
    await more(name);
    await p.mouse.move(900, 450);
    await sleep(500);
    await shot(file);
  }
};
