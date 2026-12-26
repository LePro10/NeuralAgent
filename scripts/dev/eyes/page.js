// Runs inside the app's page (sent with `eval`): finding elements, watching boxes, the audit.
// Plain functions; eyes.mjs sends this file and calls one of them.
const INTERACTIVE = 'button,a[href],input,textarea,select,summary,[role="button"],[role="tab"],[role="menuitem"],[role="menuitemradio"],[role="menuitemcheckbox"],[role="option"],[role="switch"],[role="checkbox"],[role="radio"],[role="slider"],[contenteditable="true"],[tabindex]:not([tabindex="-1"])';
const clean = (s) => (s ?? "").replace(/\s+/g, " ").trim();
function nameOf(el) {
  const by = el.getAttribute("aria-labelledby");
  return clean(
    el.getAttribute("aria-label") ||
      (by && by.split(/\s+/).map((id) => document.getElementById(id)?.textContent ?? "").join(" ")) ||
      el.labels?.[0]?.textContent ||
      (el.matches("input,textarea,select") ? el.getAttribute("placeholder") : el.textContent) ||
      el.querySelector("img[alt]")?.alt ||
      el.querySelector("svg title")?.textContent ||
      el.getAttribute("title") ||
      el.getAttribute("data-placeholder"),
  );
}
function visible(el) {
  const r = el.getBoundingClientRect();
  if (r.width < 1 || r.height < 1 || r.right <= 0 || r.bottom <= 0 || r.left >= innerWidth || r.top >= innerHeight) return null;
  return el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && !el.closest("[inert]") ? r : null;
}
/** Is a press at the middle of `el` one on `el`? */
function hittable(el, r) {
  const hit = document.elementFromPoint(Math.min(innerWidth - 1, Math.max(0, r.x + r.width / 2)), Math.min(innerHeight - 1, Math.max(0, r.y + r.height / 2)));
  return !!hit && (el.contains(hit) || hit.contains(el) || hit.closest("label") === el.closest("label") && !!hit.closest("label"));
}
const box = (r) => [Math.round(r.x * 10) / 10, Math.round(r.y * 10) / 10, Math.round(r.width * 10) / 10, Math.round(r.height * 10) / 10];
const label = (el) => `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ""}${[...el.classList].slice(0, 2).map((c) => `.${c}`).join("")}${nameOf(el) ? ` "${nameOf(el).slice(0, 40)}"` : ""}`;

/** `css=…` or an accessible name. Returns the point to press, or what there is instead. */
function find({ target, nth = 0 }) {
  let list;
  if (target.startsWith("css=")) list = [...document.querySelectorAll(target.slice(4))].filter(visible);
  else {
    const want = clean(target).toLowerCase();
    const all = [...document.querySelectorAll(INTERACTIVE)].filter(visible);
    const texts = [...document.querySelectorAll("body *")].filter((el) => [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) && visible(el));
    for (const [pool, test] of [[all, (n) => n === want], [all, (n) => n.startsWith(want)], [all, (n) => n.includes(want)], [texts, (n) => n === want], [texts, (n) => n.includes(want)]]) {
      list = pool.filter((el) => test(nameOf(el).toLowerCase()));
      if (list.length) break;
    }
  }
  const hit = list.filter((el) => hittable(el, el.getBoundingClientRect()));
  const el = (hit.length ? hit : list)[nth];
  if (!el) return { missing: true, names: [...new Set([...document.querySelectorAll(INTERACTIVE)].filter(visible).map(nameOf).filter(Boolean))].slice(0, 60) };
  const r = el.getBoundingClientRect();
  return { x: r.x + r.width / 2, y: r.y + r.height / 2, box: box(r), what: label(el), covered: !hit.length, count: (hit.length ? hit : list).length };
}

/** Records the boxes of the screen's parts in every frame, until `unwatch`. */
function watch() {
  const parts = () => [...document.querySelectorAll('[class*="na-"],[class*="fg-"],main,aside,nav,header,footer,button,h1,h2,input,textarea')].filter(visible).slice(0, 220);
  const ids = new WeakMap();
  const names = [];
  const frames = [];
  const run = (window.__eyesWatch = { frames, names, on: true });
  let list = parts();
  let n = 0;
  const tick = (now) => {
    if (!run.on || frames.length > 900) return;
    if (n++ % 6 === 0) list = parts();
    const f = { t: now, b: [] };
    for (const el of list) {
      if (!el.isConnected) continue;
      let id = ids.get(el);
      if (id === undefined) ids.set(el, (id = names.push(label(el)) - 1));
      const r = el.getBoundingClientRect();
      if (r.width && r.height) f.b.push([id, ...box(r)]);
    }
    frames.push(f);
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  return true;
}
function unwatch() {
  const run = window.__eyesWatch;
  if (!run) return { names: [], frames: [] };
  run.on = false;
  return { names: run.names, frames: run.frames };
}

// ── audit ──
const rgba = (s) => {
  const c = document.createElement("canvas");
  c.width = c.height = 1;
  const x = (rgba.ctx ??= c.getContext("2d", { willReadFrequently: true }));
  x.clearRect(0, 0, 1, 1);
  x.fillStyle = "#000";
  x.fillStyle = s;
  x.fillRect(0, 0, 1, 1);
  const d = x.getImageData(0, 0, 1, 1).data;
  return [d[0], d[1], d[2], d[3] / 255];
};
const over = (top, under) => {
  const a = top[3] + under[3] * (1 - top[3]);
  return a ? [0, 1, 2].map((i) => (top[i] * top[3] + under[i] * under[3] * (1 - top[3])) / a).concat(a) : [0, 0, 0, 0];
};
const lum = (c) => [0.2126, 0.7152, 0.0722].reduce((s, k, i) => s + k * ((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))(c[i] / 255), 0);
/** The colour behind `el`, or null where a picture, a gradient or glass makes it unknowable here. */
function backdrop(el) {
  let acc = [0, 0, 0, 0];
  for (let e = el; e; e = e.parentElement) {
    const s = getComputedStyle(e);
    if (s.backgroundImage !== "none" || (s.backdropFilter && s.backdropFilter !== "none") || e.hasAttribute("data-fg-native")) return null;
    const c = rgba(s.backgroundColor);
    acc = over(acc, c);
    if (acc[3] > 0.98) return acc;
  }
  return null;
}
const ownText = (el) => [...el.childNodes].filter((n) => n.nodeType === 3 && n.textContent.trim());
function textRects(el) {
  const out = [];
  for (const n of ownText(el)) {
    const range = document.createRange();
    range.selectNodeContents(n);
    out.push(...range.getClientRects());
  }
  return out.filter((r) => r.width > 1 && r.height > 1);
}
const skip = (el) => el.closest('.xterm,[aria-hidden="true"],.sr-only,svg,script,style,.fg-sr-only,.fg-visually-hidden,.na-sr-only');

async function audit({ idle = 1200 } = {}) {
  const found = [];
  const add = (kind, el, detail) => found.length < 300 && found.push({ kind, what: el ? label(el) : "", box: el ? box(el.getBoundingClientRect()) : null, detail });
  const all = [...document.querySelectorAll("body *")].filter((el) => !skip(el) && visible(el));
  const root = document.documentElement;
  if (root.scrollWidth > innerWidth + 1) add("page-overflow", null, `the page is ${root.scrollWidth}px wide in a ${innerWidth}px window`);
  const texts = [];
  for (const el of all) {
    const s = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    const scrolls = /auto|scroll/.test(s.overflowX + s.overflowY);
    const clips = /hidden|clip/.test(s.overflowX + s.overflowY);
    const has = ownText(el).length > 0;
    if (/auto|scroll/.test(s.overflowX) && el.scrollWidth > el.clientWidth + 1 && !el.matches("pre,code,textarea,input") && !el.closest("pre,.na-diff,table"))
      add("sideways-scroll", el, `${el.scrollWidth - el.clientWidth}px wider than its box`);
    if (clips && !scrolls && has && el.clientWidth > 2) {
      if (el.scrollWidth > el.clientWidth + 1 && s.textOverflow !== "ellipsis" && !/mask|gradient/.test(s.maskImage + s.webkitMaskImage))
        add("cut-text", el, `${el.scrollWidth - el.clientWidth}px cut off sideways, no ellipsis`);
      if (el.scrollHeight > el.clientHeight + 3 && s.webkitLineClamp === "none") add("cut-text", el, `${el.scrollHeight - el.clientHeight}px cut off below`);
    }
    if (has) {
      const rects = textRects(el);
      if (!rects.length) continue;
      // What of the text is really on screen: cut by every box that clips.
      let seen = rects;
      let inScroll = false;
      for (let p = el; p && p !== root; p = p.parentElement) {
        const ps = getComputedStyle(p);
        if (ps.overflowX === "visible" && ps.overflowY === "visible") continue;
        const c = p.getBoundingClientRect();
        inScroll ||= /auto|scroll/.test(ps.overflowX + ps.overflowY);
        if (p !== el && !inScroll && ps.textOverflow !== "ellipsis" && rects.some((q) => q.right > c.right + 2 || q.left < c.left - 2) && /hidden|clip/.test(ps.overflowX))
          add("cut-text", el, `runs out of ${label(p)}`);
        seen = seen.map((q) => new DOMRect(Math.max(q.x, c.x), Math.max(q.y, c.y), Math.max(0, Math.min(q.right, c.right) - Math.max(q.x, c.x)), Math.max(0, Math.min(q.bottom, c.bottom) - Math.max(q.y, c.y)))).filter((q) => q.width > 1 && q.height > 1);
      }
      seen = seen.filter((q) => {
        const hit = document.elementFromPoint(Math.min(innerWidth - 1, q.x + q.width / 2), Math.min(innerHeight - 1, q.y + q.height / 2));
        return hit && (el.contains(hit) || hit.contains(el));
      });
      if (!inScroll && rects.some((q) => q.right > innerWidth + 1 || q.left < -1)) add("outside-window", el, "text reaches past the window's edge");
      if (seen.length) texts.push({ el, rects: seen });
      // Contrast, where the background can be known.
      if (seen.length && !el.closest(":disabled,[aria-disabled='true']")) {
        const bg = backdrop(el);
        if (bg) {
          let fg = rgba(s.color);
          for (let p = el; p; p = p.parentElement) fg[3] *= Number(getComputedStyle(p).opacity);
          const c = over(fg, bg);
          const [a, b] = [lum(c), lum(bg)].sort((x, y) => y - x);
          const ratio = (a + 0.05) / (b + 0.05);
          const large = parseFloat(s.fontSize) >= 24 || (parseFloat(s.fontSize) >= 18.6 && Number(s.fontWeight) >= 600);
          if (ratio < (large ? 3 : 4.5) && el.textContent.trim().length > 1) add("contrast", el, `${ratio.toFixed(2)}:1 at ${s.fontSize}`);
        }
      }
    }
    if (el.matches(INTERACTIVE)) {
      if (!nameOf(el)) add("no-name", el, "a control without an accessible name");
      if ((r.width < 24 || r.height < 24) && !(s.display === "inline" && el.closest("p,li,td")) && hittable(el, r)) {
        // A small drawing with a larger target around it is fine: look 12px out from the middle.
        const cx = r.x + r.width / 2;
        const cy = r.y + r.height / 2;
        const big = [[-11, 0], [11, 0], [0, -11], [0, 11]].every(([dx, dy]) => el.contains(document.elementFromPoint(cx + dx, cy + dy)));
        if (!big) add("small-target", el, `${Math.round(r.width)}×${Math.round(r.height)}`);
      }
      if (r.right > innerWidth + 1 || r.left < -1 || r.bottom > innerHeight + 1 || r.top < -1) {
        let scrolled = false;
        for (let p = el.parentElement; p; p = p.parentElement) scrolled ||= /auto|scroll/.test(getComputedStyle(p).overflowX + getComputedStyle(p).overflowY);
        if (!scrolled) add("outside-window", el, "a control partly outside the window");
      }
    }
  }
  for (let i = 0; i < texts.length; i++)
    for (let j = i + 1; j < texts.length; j++) {
      const a = texts[i];
      const b = texts[j];
      if (a.el.contains(b.el) || b.el.contains(a.el)) continue;
      const hit = a.rects.some((q) => b.rects.some((p) => Math.min(q.right, p.right) - Math.max(q.x, p.x) > 2 && Math.min(q.bottom, p.bottom) - Math.max(q.y, p.y) > 4));
      if (hit) add("text-overlap", a.el, `over ${label(b.el)}`);
    }
  // While nothing happens: boxes that move, and frames that take long.
  watch();
  await new Promise((r) => setTimeout(r, idle));
  const { names, frames } = unwatch();
  const first = new Map();
  const moved = new Set();
  for (const f of frames)
    for (const [id, x, y] of f.b) {
      const was = first.get(id);
      if (!was) first.set(id, [x, y]);
      else if (Math.abs(was[0] - x) + Math.abs(was[1] - y) > 2) moved.add(names[id]);
    }
  for (const what of [...moved].slice(0, 20)) found.push({ kind: "moves-while-idle", what, box: null, detail: "its box moved while nothing was done" });
  for (let i = 1; i < frames.length; i++) if (frames[i].t - frames[i - 1].t > 50) found.push({ kind: "long-task", what: "", box: null, detail: `a frame of ${Math.round(frames[i].t - frames[i - 1].t)} ms while idle` });
  for (const e of window.__eyes?.errors ?? []) found.push({ kind: e.kind, what: "", box: null, detail: e.msg.slice(0, 300) });
  return { window: [innerWidth, innerHeight], found };
}
