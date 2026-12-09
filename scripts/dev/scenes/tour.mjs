// Exploration (temporary): which tour targets are on screen.
export default async ({ p, shot, sleep }) => {
  await sleep(3500);
  const found = await p.evaluate(() =>
    [...document.querySelectorAll("[data-tour]")].map((e) => {
      const r = e.getBoundingClientRect();
      return `${e.getAttribute("data-tour")} ${Math.round(r.x)},${Math.round(r.y)} ${Math.round(r.width)}x${Math.round(r.height)}`;
    }),
  );
  console.log(found.join("\n"));
  await shot("look");
};
