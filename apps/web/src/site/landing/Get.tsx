// Download: free on every computer, the visitor's own system first. No motion: this is the part that is read and used.
import { ButtonLink, CommandLine } from "fluid-goo";
import { INSTALL_CMD } from "../content";
import { PLATFORMS } from "../content/platforms";
import { OS_LABEL, useRelease } from "../ui/release";
import "./get.css";

export function Get() {
  const { cta, latest, os, phone } = useRelease();
  const ordered = [...PLATFORMS].sort((a, b) => Number(b.id === os) - Number(a.id === os));
  const terminal = os === "mac" || os === "linux" || os === "other";
  return (
    <section id="download" className="lp-block gt" aria-labelledby="get-title">
      <div className="lp-head lp-head--center">
        <h2 id="get-title" className="lp-h2">
          Free on every computer.
        </h2>
        <p className="lp-lead">Open source under the AGPL-3.0, with the same app on macOS, Windows and Linux.</p>
      </div>
      <div className="gt__grid">
        <div className="gt__main">
          <p className="gt__os">{phone ? "On your phone" : os === "other" ? "For your computer" : OS_LABEL[os]}</p>
          <div className="gt__actions">
            <ButtonLink size="lg" href={cta.href}>
              {cta.label}
            </ButtonLink>
            <ButtonLink size="lg" variant="glass" href="/download/">
              All downloads
            </ButtonLink>
          </div>
          {latest && <p className="lp-fine">Version {latest.version}</p>}
          {terminal && (
            <div className="gt__cmd">
              <p className="lp-fine">Or in a terminal</p>
              <CommandLine command={INSTALL_CMD} />
            </div>
          )}
        </div>
        <ul className="gt__list" aria-label="All builds">
          {ordered.map((p) => (
            <li key={p.id} className={p.id === os ? "is-you" : undefined}>
              <span className="gt__name">{p.name}</span>
              <span className="gt__detail">{p.detail}</span>
              <span className="gt__links">
                {p.id === "ios" ? (
                  <a href="/app/">Open the web remote</a>
                ) : (
                  p.links.map((l) => (
                    <a key={l.kind} href={latest?.downloads[l.kind] ?? "/download/"}>
                      {l.label}
                    </a>
                  ))
                )}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
