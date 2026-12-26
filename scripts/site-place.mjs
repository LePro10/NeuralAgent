// The glass of the website: every photograph of the place (apps/web/src/site/media/hour-<name>.webp and -tall.webp) once more as it
// looks through frosted glass, small and blurred: hour-<name>-soft.webp and -soft-tall.webp. The page lays it exactly under the
// photograph and shows it only inside the glass (frame/Place.tsx), so nothing is blurred while somebody scrolls.
//   node scripts/site-place.mjs [name ...]        needs ffmpeg and cwebp. Run it after every change of a photograph.
import { execFileSync } from "node:child_process";
import { mkdtempSync, readdirSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const MEDIA = fileURLToPath(new URL("../apps/web/src/site/media/", import.meta.url));
const want = process.argv.slice(2);
const names = readdirSync(MEDIA).map((f) => /^hour-([a-z0-9]+)\.webp$/.exec(f)?.[1]).filter((n) => n && (!want.length || want.includes(n)));
const dir = mkdtempSync(join(tmpdir(), "na-place-"));
for (const n of names)
  for (const [from, to, w, h, sigma] of [["", "-soft", 480, 300, 7], ["-tall", "-soft-tall", 246, 500, 9]]) {
    const [src, png, out] = [join(MEDIA, `hour-${n}${from}.webp`), join(dir, "a.png"), join(MEDIA, `hour-${n}${to}.webp`)];
    execFileSync("dwebp", ["-quiet", src, "-o", join(dir, "in.png")]);
    execFileSync("ffmpeg", ["-v", "error", "-y", "-i", join(dir, "in.png"), "-vf", `scale=${w}:${h}:flags=area,gblur=sigma=${sigma}:steps=3,eq=saturation=1.3`, png]);
    execFileSync("cwebp", ["-quiet", "-q", "88", "-sharp_yuv", "-m", "6", png, "-o", out]);
    console.log(`  hour-${n}${to}.webp ${statSync(out).size} B`);
  }
rmSync(dir, { recursive: true, force: true });
