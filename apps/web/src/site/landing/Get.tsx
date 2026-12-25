// Download: the visitor's own system first and large, the others as a plain list. What the installers ask on the way in
// (nothing is notarized or code-signed yet) stands right under the button, not in small print elsewhere.
import { ButtonLink, CommandLine } from "fluid-goo";
import { INSTALL_CMD } from "../content";
import { PLATFORMS } from "../content/platforms";
import { SendToComputer } from "../pages/download/SendToComputer";
import { useRelease } from "../ui/release";

const FIRST_START: Record<string, string> = {
  mac: "Not notarized by Apple yet. The command installs it without the security prompt; with the download, allow it once in System Settings.",
  windows: "Not code-signed yet: SmartScreen asks once. Choose More info, then Run anyway. The Windows build is not tested by hand yet.",
  linux: "Built automatically and not tested by hand yet.",
  other: "The installers are not notarized or code-signed yet, so your system may ask once.",
};

export function Get() {
  const { cta, latest, os, phone } = useRelease();
  const terminal = os === "mac" || os === "linux" || os === "other";
  return (
    <section id="download" className="lp-block gt" aria-labelledby="get-title">
      <h2 id="get-title" className="lp-h2">
        Get NeuralAgent
      </h2>
      <div className="gt__cols">
        <div className="gt__you">
          <p className="lp-lead">{phone ? "It runs on your computer: macOS, Windows or Linux. Send yourself the link." : "Free and open source, for macOS, Windows and Linux."}</p>
          {phone ? (
            <SendToComputer size="lg" variant="primary" />
          ) : (
            <ButtonLink size="lg" href={cta.href}>
              {cta.label}
            </ButtonLink>
          )}
          {terminal && (
            <div className="gt__cmd">
              <CommandLine command={INSTALL_CMD} />
            </div>
          )}
          {!phone && <p className="lp-fine">{FIRST_START[os] ?? FIRST_START.other}</p>}
        </div>
        <ul className="gt__list" aria-label="All builds">
          {PLATFORMS.map((p) => (
            <li key={p.id}>
              <span className="gt__name">{p.name}</span>
              <span className="gt__detail">{p.detail}</span>
              <span className="gt__links">
                {p.id === "ios" ? (
                  <a href="/app/">Web remote</a>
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
      <p className="lp-fine">
        {latest ? `Version ${latest.version}. ` : ""}The phone apps are the remote for your computer. Remote access is by invitation for now. <a href="/download/" style={{ whiteSpace: "nowrap" }}>All downloads and notes</a>
      </p>
    </section>
  );
}
