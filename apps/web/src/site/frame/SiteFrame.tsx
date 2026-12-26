// The frame of every public page: the header on the page's one left edge, the page, the footer. Plain markup, no state.
// Styles: site.css. Links: FRAME_NAV and FRAME_FOOTER in ../content.ts. `<a data-get>` is filled in by client.ts.
import type { ReactNode } from "react";
import { FRAME_FOOTER, FRAME_NAV } from "../content";
import { FrameMark } from "./Mark";

export function SiteFrame({ children, current, className }: { children: ReactNode; current: string; className?: string }) {
  return (
    <div className={`page${className ? ` ${className}` : ""}`} id="top">
      <a className="skip" href="#main">Skip to the page</a>
      <header className="bar edge">
        <a className="bar__home" href="/" aria-current={current === "/" ? "page" : undefined}>
          <FrameMark />
          NeuralAgent
        </a>
        <nav aria-label="Pages">
          {FRAME_NAV.map((l) => (
            <a key={l.href} href={l.href} aria-current={l.href === current ? "page" : undefined}>{l.label}</a>
          ))}
        </nav>
        {current !== "/download/" && <a className="pill pill--small" href="/download/">Download</a>}
      </header>
      <main id="main">{children}</main>
      <footer className="foot edge">
        <div className="foot__name">
          <FrameMark />
          <p>Your coding agents, side by side, on your own computer.</p>
        </div>
        <nav aria-label="All pages">
          {FRAME_FOOTER.map((c) => (
            <ul key={c.title} aria-label={c.title}>
              {c.links.map((l) => (
                <li key={l.href}><a href={l.href}>{l.label}</a></li>
              ))}
            </ul>
          ))}
        </nav>
        <p className="foot__fine">© 2026 Leandro Probst. Open source under the AGPL-3.0.<span data-version /></p>
      </footer>
    </div>
  );
}

/** The two things a visitor can do, in that order. client.ts names the visitor's system and points at its build. */
export function Actions() {
  return (
    <p className="actions">
      <a className="pill" href="/download/" data-get>Download</a>
      <a className="more" href="/demo/">Try it in your browser</a>
    </p>
  );
}
