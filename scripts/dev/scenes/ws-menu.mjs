// Desktop sidebar workspaces: the right-click menu, renaming in place, moving a workspace and the
// "Remove" dialog. Rows are the library's NavList rows (`[data-value]`; an agent's has the prefix `agent:`) inside [data-tour=workspaces].
// Usage: node scripts/dev/shot.mjs ws-menu --devices desk
// The scene puts the name and the order back, so it can run again on the same home.
export default async ({ p, shot, sleep, phone }) => {
  if (phone) return;
  await sleep(2200);
  const rows = p.locator('[data-tour=workspaces] [data-value]:not([data-value^="agent:"])');
  const names = () => rows.locator(".na-side__ws").allTextContents();
  const menu = async (row, item) => {
    await row.click({ button: "right" });
    await sleep(450);
    if (item) await p.getByRole("menuitem", { name: item }).click();
  };
  const before = await names();
  console.log("order before", before);

  const first = rows.first();
  await first.hover();
  await sleep(300);
  await menu(first);
  await shot("01-menu", { clip: { x: 0, y: 0, width: 480, height: 640 } });
  await p.getByRole("menuitem", { name: "Rename" }).click();
  await sleep(400);
  await shot("02-renaming", { clip: { x: 0, y: 0, width: 300, height: 600 } });
  await p.keyboard.press("ControlOrMeta+a");
  await p.keyboard.type("Renamed");
  await p.keyboard.press("Enter");
  await sleep(600);
  console.log("after rename", await names());

  // Move the first workspace one down, with the menu (rows are not dragged).
  await menu(rows.first(), "Move down");
  await sleep(900);
  console.log("after move down", await names());
  await shot("03-moved", { clip: { x: 0, y: 0, width: 300, height: 600 } });

  await menu(rows.nth(1), "Remove…");
  await sleep(600);
  await shot("04-remove");
  await p.getByRole("button", { name: "Cancel" }).click();
  await sleep(400);

  // Back to how it was.
  await menu(rows.nth(1), "Move up");
  await sleep(700);
  await menu(rows.first(), "Rename");
  await sleep(300);
  await p.keyboard.press("ControlOrMeta+a");
  await p.keyboard.type(before[0]);
  await p.keyboard.press("Enter");
  await sleep(600);
  console.log("restored", await names());
};
