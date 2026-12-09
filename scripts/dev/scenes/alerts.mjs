// Settings → Notifications: sound, notification, both or nothing for this device.
// Usage: node scripts/dev/shot.mjs alerts
export default async ({ p, shot, sleep, go, tap, phone }) => {
  await sleep(2200);
  await go("Settings");
  await sleep(700);
  const row = phone
    ? p.locator(".na-set-root .fg-setting__label").filter({ hasText: /^Notifications$/ }).first()
    : p.locator(".na-settings__nav .fg-nav__item").filter({ hasText: /^Notifications$/ }).first();
  if (phone) await tap(row);
  else await row.click();
  await sleep(900);
  await shot("01-notifications");
  // The choice is a menu of four.
  const menu = p.locator('[data-setting="alerts"] button').last();
  if (phone) await tap(menu);
  else await menu.click();
  await sleep(600);
  await shot("02-choices");
  const option = p.getByRole("option", { name: /^Sound only/ }).first();
  if (phone) await tap(option);
  else await option.click();
  await sleep(500);
  await shot("03-sound-only");
};
