// Eyes harness (src/eyes): runs before the page's own scripts, in a test instance only.
(() => {
  if (window.__eyes) return;
  const E = (window.__eyes = { errors: [] });
  const text = (a) => (a instanceof Error ? `${a.message}\n${a.stack ?? ""}` : typeof a === "string" ? a : (() => { try { return JSON.stringify(a); } catch { return String(a); } })());
  const push = (kind, msg) => {
    if (E.errors.length < 500) E.errors.push({ kind, msg: String(msg).slice(0, 2000), at: Math.round(performance.now()) });
  };
  for (const level of ["error", "warn"]) {
    const orig = console[level].bind(console);
    console[level] = (...a) => (push(`console.${level}`, a.map(text).join(" ")), orig(...a));
  }
  addEventListener("error", (e) => {
    // ("Script error." without a file is the harness's own `eval` that did not parse.)
    if (!e.error && e.message === "Script error." && !e.filename) return;
    push("error", e.error ? text(e.error) : e.message || `failed to load ${e.target?.src || e.target?.href || "?"}`);
  }, true);
  addEventListener("unhandledrejection", (e) => push("rejection", text(e.reason)));
  addEventListener("securitypolicyviolation", (e) => push("csp", `${e.violatedDirective} ${e.blockedURI}`));
  // A native context menu would open on the owner's screen and hold the main thread.
  addEventListener("contextmenu", (e) => e.preventDefault());
  // The times of the page's own frames between rec() and stop().
  let on = null;
  E.rec = () => {
    const run = (on = { t: [] });
    const tick = (now) => {
      if (on !== run || run.t.length > 6000) return;
      run.t.push(Math.round(now * 10) / 10);
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    return true;
  };
  E.stop = () => {
    const t = on?.t ?? [];
    on = null;
    return t;
  };
})();
