// The film of the first screen: one story, filmed twice (the window and the phone), played together. It starts by itself once,
// when the stage is well in view, and rests on its last picture. Until then the first picture stands there, from the HTML.
// No film with "reduce motion" (the last picture stands from the start, by the HTML), with a data saver, or where a browser
// refuses to play: then the last picture is shown.
const FILMS = import.meta.glob("../media/film-*.mp4", { eager: true, query: "?url", import: "default" }) as Record<string, string>;
const ENDS = import.meta.glob("../media/*-end-*.webp", { eager: true, query: "?url", import: "default" }) as Record<string, string>;

const is = (q: string) => matchMedia(q).matches;
const look = () => (is("(prefers-color-scheme: dark)") ? "dark" : "light");
type Camera = "window" | "narrow" | "phone";
/** What stands on the stage at this page width (the same steps as in Landing.tsx). */
const cameras = (): Camera[] => (is("(max-width: 699.98px)") ? ["phone"] : is("(max-width: 1419.98px)") ? ["narrow", "phone"] : ["window", "phone"]);

export function film() {
  const stage = document.querySelector<HTMLElement>("[data-film]");
  const replay = document.querySelector<HTMLButtonElement>(".replay");
  if (!stage || !replay || is("(prefers-reduced-motion: reduce)")) return;
  /** The first picture; the film and the last picture stand after it (inside a <picture> its sources would win). */
  const first = (c: Camera) => stage.querySelector<HTMLElement>(c === "phone" ? ".phone__screen > picture" : ".win__face > picture")!;

  let videos: HTMLVideoElement[] = [];
  let over = false;

  /** The last picture, sharp, over the last frame. */
  function rest() {
    over = true;
    for (const c of cameras()) {
      const img = new Image();
      img.className = "rest";
      img.alt = "";
      img.src = ENDS[`../media/${c}-end-${look()}.webp`]!;
      img.decode().catch(() => {}).then(() => {
        const all = first(c).parentElement!;
        all.querySelectorAll(".rest").forEach((e) => e.remove());
        (all.querySelector("video") ?? first(c)).after(img);
      });
    }
    replay!.hidden = false;
  }

  function load() {
    videos.forEach((v) => v.remove());
    videos = cameras().map((c) => {
      const v = document.createElement("video");
      v.muted = true;
      v.playsInline = true;
      v.preload = "auto";
      v.disablePictureInPicture = true;
      v.setAttribute("aria-hidden", "true");
      v.src = FILMS[`../media/film-${c}-${look()}.mp4`]!;
      first(c).after(v);
      return v;
    });
    const lead = videos[0]!;
    lead.addEventListener("ended", rest, { once: true });
    // Two films, one clock: the second follows the first when they drift apart further than an eye notices.
    lead.addEventListener("timeupdate", () => {
      for (const v of videos.slice(1)) if (!v.ended && Math.abs(v.currentTime - lead.currentTime) > 0.1) v.currentTime = lead.currentTime;
    });
  }

  async function play() {
    over = false;
    replay!.hidden = true;
    try {
      load();
      // Both have their first frames before either is seen (a phone's browser loads only once it is asked to play).
      await Promise.all(videos.map((v) => v.play()));
      for (const v of videos) v.currentTime = 0;
      videos.forEach((v) => (v.dataset.on = ""));
      stage!.querySelectorAll(".rest").forEach((e) => e.remove());
    } catch {
      videos.forEach((v) => v.remove());
      videos = [];
      rest();
    }
  }

  // Another width or another light: the pictures of the page change by themselves; the film ends there.
  const changed = () => {
    if (!videos.length && !over) return;
    videos.forEach((v) => v.remove());
    videos = [];
    rest();
  };
  for (const q of ["(prefers-color-scheme: dark)", "(max-width: 699.98px)", "(max-width: 1419.98px)"]) matchMedia(q).addEventListener("change", changed);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && !over) videos.forEach((v) => v.paused && !v.ended && void v.play().catch(() => {}));
  });
  replay.addEventListener("click", () => void play());

  if ((navigator as { connection?: { saveData?: boolean } }).connection?.saveData) return rest();
  const io = new IntersectionObserver(
    ([e]) => {
      // Half of the stage, or as much of it as fits the screen.
      if (!e || e.intersectionRect.height < Math.min(e.boundingClientRect.height, innerHeight) * 0.5) return;
      io.disconnect();
      // The first picture is read before anything happens in it.
      setTimeout(() => void play(), 700);
    },
    { threshold: [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8] },
  );
  io.observe(stage);
}
