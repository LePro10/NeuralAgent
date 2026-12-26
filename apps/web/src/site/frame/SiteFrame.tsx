// The frame of every public page: the place it stands in, the header, the page, the footer. Plain markup, no state. A page says where it
// is (`current`) and takes its hour from PLACE.pages (../place.ts). Styles: ../place.css. Links: FRAME_NAV and FRAME_FOOTER in
// ../content.ts. `<a data-get>` is filled in by client.ts.
import type { ReactNode } from "react";
import { FRAME_FOOTER, FRAME_NAV } from "../content";
import { PLACE } from "../place";
import { FrameMark } from "./Mark";
import { Hours, Place } from "./Place";

/** The same header on every page, /demo/ included; the Download button always stands in the same place. */
export function SiteHeader({ current, get = "/download/" }: { current: string; get?: string }) {
  return (
    <header className="bar">
      <a className="bar__home" href="/" aria-current={current === "/" ? "page" : undefined}>
        <FrameMark />
        NeuralAgent
      </a>
      <nav aria-label="Pages">
        {FRAME_NAV.map((l) => (
          <a key={l.href} href={l.href} aria-current={l.href === current ? "page" : undefined}>{l.label}</a>
        ))}
      </nav>
      <a className="pill pill--small" href={get} aria-current={current === "/download/" ? "page" : undefined}>Download</a>
    </header>
  );
}

/** `get`: where the header's button leads (on /download/ itself: the build for this computer). */
export function SiteFrame({ children, current, get, className }: { children: ReactNode; current: string; get?: string; className?: string }) {
  return (
    <Hours value={PLACE.pages[current] ?? PLACE.pages["/404"]!}>
      <div className={`page${className ? ` ${className}` : ""}`} id="top">
        <a className="skip" href="#main">Skip to the page</a>
        <Place />
        <SiteHeader current={current} get={get} />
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
    </Hours>
  );
}

/** The two things a visitor can do, in that order and in the same light. client.ts names the visitor's system. */
export function Actions() {
  return (
    <p className="actions">
      <a className="pill" href="/download/" data-get>Download</a>
      <a className="pill pill--quiet" href="/demo/">Try it in your browser</a>
    </p>
  );
}
