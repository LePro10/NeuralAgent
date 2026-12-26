// The glass of the website: every photograph of the place (apps/web/src/site/media/hour-<name>.webp) once more as it
// looks through frosted glass, small and blurred: hour-<name>-soft.webp. The page lays it exactly over the
// photograph and shows it only where the glass is frosted (frame/Place.tsx), so nothing is blurred while somebody scrolls.
//   node scripts/site-place.mjs [name ...]        needs ffmpeg and cwebp. Run it after every change of a photograph.
import { execFileSync } from "node:child_process";
import { mkdtempSync, readdirSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const MEDIA = fileURLToPath(new URL("../apps/web/src/site/media/", import.meta.url));
const want = process.argv.slice(2);
const names = readdirSync(MEDIA).map((f) => /^hour-([a-z0-9]+)\.webp$/.exec(f)?.[1]).filter((n) => n && (!want.length || want.includes(n)));
/** Frosted glass scatters light: by day what is behind it gets brighter, in the evening and at night it dims, so that the app's words can be
    read on water, stone and sky alike (4.5:1). By day the app's ink is dark, from the blue hour on it is light. */
const TONE = { noon: "0/0.2 0.42/0.47 1/0.98", golden: "0/0.24 0.5/0.6 1/1" };
const DIM = "0/0.03 0.5/0.42 1/0.7";
const dir = mkdtempSync(join(tmpdir(), "na-place-"));
for (const n of names) {
  const [src, png, out] = [join(MEDIA, `hour-${n}.webp`), join(dir, "a.png"), join(MEDIA, `hour-${n}-soft.webp`)];
  execFileSync("dwebp", ["-quiet", src, "-o", join(dir, "in.png")]);
  execFileSync("ffmpeg", ["-v", "error", "-y", "-i", join(dir, "in.png"), "-vf", `scale=480:300:flags=area,gblur=sigma=3:steps=3,eq=saturation=1.45,curves=all='${TONE[n] ?? DIM}'`, png]);
  execFileSync("cwebp", ["-quiet", "-q", "88", "-sharp_yuv", "-m", "6", png, "-o", out]);
  console.log(`  hour-${n}-soft.webp ${statSync(out).size} B`);
}
rmSync(dir, { recursive: true, force: true });
