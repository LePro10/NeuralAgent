// Runs in every frame before its page (preview.rs); only the page of a preview pane has work here.
(() => {
  // The app itself: it learns that the frames in it will speak.
  if (window.parent === window) return void (window.__NA_PREVIEW__ = true);
  if (window.parent !== window.top) return;
  const app = window.parent;
  const say = (m) => app.postMessage({ naPreview: 1, ...m }, "*");
  const mac = navigator.platform.startsWith("Mac");

  // Where the page is, also when it goes on without loading (a router).
  let last = "";
  const where = (how) => {
    if (location.href === last) return;
    last = location.href;
    say({ url: last, how });
  };
  const back = () => performance.getEntriesByType("navigation")[0]?.type === "back_forward";
  for (const [name, how] of [["pushState", "push"], ["replaceState", "replace"]]) {
    const own = history[name];
    history[name] = function (...a) {
      const r = own.apply(this, a);
      where(how);
      return r;
    };
  }
  // (A click on `#there` moves on, Back moves back: the app looks up which it was.)
  addEventListener("popstate", () => where("pop"));
  addEventListener("hashchange", () => where("pop"));
  addEventListener("pageshow", (e) => {
    if (e.persisted) last = "";
    where("pop");
    say({ loaded: true, empty: !document.body?.childNodes.length });
  });
  where(back() ? "pop" : "push");

  // The app's own shortcuts work wherever the last click was. Everything else is the page's.
  addEventListener(
    "keydown",
    (e) => {
      if (!e.isTrusted || !(mac ? e.metaKey && !e.ctrlKey : e.ctrlKey && e.shiftKey)) return;
      if (!/^(Digit[0-9]|Key[TWDNKBJ]|Enter|Bracket(Left|Right)|Comma|Backslash)$/.test(e.code)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      say({ key: { code: e.code, key: e.key, metaKey: e.metaKey, ctrlKey: e.ctrlKey, shiftKey: e.shiftKey, altKey: e.altKey } });
    },
    true,
  );
  addEventListener("pointerdown", (e) => e.isTrusted && say({ press: true }), true);

  addEventListener("message", (e) => {
    if (e.source !== app || !e.data || e.data.naPreview !== 1) return;
    if (e.data.go === "back") history.back();
    else if (e.data.go === "forward") history.forward();
    else if (e.data.go === "reload") location.reload();
  });
})();
