// Settings → System (D58-D60): permissions, the guided setup, autostart, long tasks and the service.
// Desktop needs the fake OS side of dev-browser.tsx: --hash "&system=missing" (or "granted").
// Without it (phone/web) the page shows the remote view: the service from `host_system`.
// Usage: node scripts/dev/shot.mjs system --devices desk,small --schemes dark --hash "&system=missing"
export default async ({ p, shot, sleep, go, tap, phone }) => {
  await sleep(2200);
  await go("Settings");
  await sleep(600);
  const row = phone
    ? p.locator(".na-set-root .fg-setting__label").filter({ hasText: /^System$/ }).first()
    : p.locator(".na-settings__nav .fg-nav__item").filter({ hasText: /^System$/ }).first();
  await row.evaluate((e) => e.scrollIntoView({ block: "center" }));
  await sleep(300);
  if (phone) await tap(row);
  else await row.click();
  await sleep(1500);
  await shot("01-system");
  // The banner over the list starts the guided setup.
  const setup = p.getByRole("button", { name: /^Set up$/ }).first();
  if (await setup.count()) {
    if (phone) await tap(setup);
    else await setup.click();
    await sleep(800);
    await shot("02-guide-step1");
    await sleep(4000);
    await shot("03-guide-step2");
  }
  const start = p.locator('[data-setting="autostart"]').last();
  if (await start.count()) {
    await start.evaluate((e) => e.scrollIntoView({ block: "center" }));
    await sleep(500);
    await shot("04-autostart");
  }
  const service = p.locator('[data-setting="service"]').last();
  if (await service.count()) {
    await service.evaluate((e) => e.scrollIntoView({ block: "center" }));
    await sleep(300);
    if (phone) await tap(service);
    else await service.click();
    await sleep(900);
    await shot("05-service");
  }
};
