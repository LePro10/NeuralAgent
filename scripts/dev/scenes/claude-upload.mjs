// A big chat attachment goes in pieces (feature `upload_pieces`): the chip fills with the
// progress, the path lands in the draft, and a chip removed half way stops the upload and leaves
// no hidden part on the computer. Fixture env (a stand-in shell is enough, no real CLI):
//   CLAUDE_CONFIG_DIR=/tmp/na-rc2-claude node scripts/dev/env.mjs up --home /tmp/na-rc2 --port 1487 --seed
//   mkfile -n 300m /tmp/na-upload-300m.bin
//   node scripts/dev/shot.mjs claude-upload file=/tmp/na-upload-300m.bin --home /tmp/na-rc2 --port 1487 --devices desk --schemes dark
// Prints what the chip and the uploads folder show over time.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

export default async function scene({ p, shot, sleep, home, args }) {
  const o = Object.fromEntries(args.map((a) => (a.includes("=") ? [a.slice(0, a.indexOf("=")), a.slice(a.indexOf("=") + 1)] : [a, "1"])));
  const file = o.file ?? "/tmp/na-upload-300m.bin";
  const size = statSync(file).size;
  const { W, S } = JSON.parse(readFileSync(join(home, "seed.json"), "utf8"));
  const dir = join(home, "uploads", S.docs);
  const listing = () => {
    try {
      return readdirSync(dir).map((n) => `${n} ${(statSync(join(dir, n)).size / 1048576).toFixed(1)} MB`);
    } catch {
      return [];
    }
  };
  await p.evaluate(([id]) => {
    const key = "neuralagent.ui";
    const cur = JSON.parse(localStorage.getItem(key) ?? '{"state":{},"version":0}');
    cur.state = { ...cur.state, workspace: id, claudeView: true };
    localStorage.setItem(key, JSON.stringify(cur));
    localStorage.setItem("na-usage-notice", "1");
  }, [W["product-docs"]]);
  await p.reload();
  await sleep(3000);
  const chat = p.getByRole("tab", { name: "Chat" }).first();
  if (await chat.count()) await chat.click().catch(() => {});
  await sleep(1500);
  const view = p.locator(".cc-view").first();
  await view.locator(".cc-scroll").click({ position: { x: 40, y: 40 } });
  const input = view.locator('input[type="file"]').first();
  console.log("claude-upload: file inputs", await view.locator('input[type="file"]').count(), "before:", JSON.stringify(listing()));
  const chip = () =>
    p.evaluate(() => {
      const c = document.querySelector(".cc-view[data-focused] .fg-composer-attachment, .cc-view[data-focused] [class*='attachment']");
      const field = document.querySelector(".cc-view[data-focused] textarea");
      return { chip: c ? (c.getAttribute("aria-label") ?? c.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 80) : null, field: field?.value ?? "" };
    });

  // 1. The whole file.
  const t0 = Date.now();
  await input.setInputFiles(file);
  let shotMid = false;
  for (;;) {
    await sleep(2000);
    const c = await chip();
    const s = Math.round((Date.now() - t0) / 1000);
    console.log(`claude-upload: +${s}s chip="${c.chip}" parts=${JSON.stringify(listing())}`);
    if (!shotMid && s >= 6) {
      shotMid = true;
      await shot("1-uploading");
    }
    if (c.field.includes("/uploads/") || s > 240) {
      console.log(`claude-upload: done in ${s}s, draft="${c.field.slice(-90)}"`);
      break;
    }
  }
  await shot("2-done");
  const done = listing().find((l) => !l.startsWith(".na-upload-"));
  console.log(`claude-upload: stored ${done} (sent ${(size / 1048576).toFixed(1)} MB)`);

  // 2. Removed half way: stopped, and no part left.
  await view.locator("textarea").first().fill("");
  const rm = async () => {
    const b = p.locator(".cc-view[data-focused]").getByRole("button", { name: /^(Remove|Cancel)/ }).first();
    if (await b.count()) await b.click();
    else console.log("claude-upload: no remove button");
  };
  // The finished chip first.
  await rm();
  await sleep(500);
  await input.setInputFiles(file);
  await sleep(9000);
  console.log(`claude-upload: before stop parts=${JSON.stringify(listing())}`);
  await shot("3-before-stop");
  await rm();
  await sleep(3000);
  const left = listing().filter((l) => l.startsWith(".na-upload-"));
  console.log(`claude-upload: after stop parts=${JSON.stringify(left)} ${left.length ? "FAIL a part stayed" : "ok, no part left"}`);
  await shot("4-stopped");
}
