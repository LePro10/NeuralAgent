// /download/: the visitor's own build first (version and date from /api/releases/latest), every other build, the Terminal
// command, the first start and what is needed per system, the phone remote. When the release server
// does not answer, everything works as well: /download/latest/<kind> always leads to the newest build.
import type { ReactNode } from "react";
import { GITHUB, INSTALL_CMD, MAIL } from "../../content";
import { CommandLine } from "../../frame/Copy";
import { Sheet } from "../../frame/Place";
import { SiteFrame } from "../../frame/SiteFrame";
import { shortDate, type Os } from "../../ui/release";
import { useRelease } from "../../ui/useRelease";
import { Column, PageHead } from "../shared/PageHead";
import { SendToComputer } from "./SendToComputer";
import { fileName, KINDS, listKinds, primaryKind, useMacArch, WEB_REMOTE, type MacArch } from "./platforms";

type Rel = ReturnType<typeof useRelease>;
const DEB_HINT = "sudo apt install ./NeuralAgent_*.deb";
const SCRIPT_URL = `${GITHUB}/blob/main/apps/web/public/install.sh`;

/** A button label as the system shows it. */
const B = ({ children }: { children: ReactNode }) => <b className="dl-b">{children}</b>;

const STEPS: { os: Os; title: string; note: string; needs: string; steps: ReactNode[] }[] = [
  {
    os: "mac", title: "macOS", note: "The app is not notarized by Apple yet.", needs: "macOS 12 or later, Apple silicon and Intel. The daily-driven build.",
    steps: [
      <>Install with the Terminal command above: no prompt at all. Or open the .dmg and drag NeuralAgent to Applications.</>,
      <>If macOS refuses the first start, open System Settings, then Privacy &amp; Security, scroll down and choose <B>Open Anyway</B>.</>,
      <>From then on the app updates itself.</>,
    ],
  },
  {
    os: "windows", title: "Windows", note: "The installer is not code-signed yet.", needs: "64-bit Windows. Built automatically, not tested by hand yet.",
    steps: [<>Run the setup .exe.</>, <>If SmartScreen says Windows protected your PC, choose <B>More info</B>, then <B>Run anyway</B>.</>],
  },
  {
    os: "linux", title: "Linux", note: "AppImage or .deb, built automatically.", needs: "x86_64. Not tested by hand yet.",
    steps: [
      <>AppImage: make it executable with <code className="pg-code">chmod +x</code>, then start it.</>,
      <>Debian or Ubuntu: install the .deb with <code className="pg-code">sudo apt install ./file.deb</code>.</>,
    ],
  },
  {
    os: "android", title: "Android", note: "A signed APK, installed from your browser.", needs: "Android 8.0 or later. Tested in an emulator; real-device checks are still pending.",
    steps: [<>Open the download on the phone. When Android asks, allow installs from your browser.</>, <>The app tells you when a newer APK is out.</>],
  },
  {
    os: "ios", title: "iPhone", note: "No App Store build: the web remote is the app.", needs: "Safari with Add to Home Screen.",
    steps: [
      <>Open <a href="/app/">agent.neuralhub.dev/app</a> in Safari.</>,
      <>Tap Share, then <B>Add to Home Screen</B>.</>,
      <>Open it from the Home Screen. Notifications work from there.</>,
    ],
  },
];

/** The same on every system. */
const NEEDS: [string, ReactNode][] = [
  ["Agents", "The coding agents are installed separately (one click inside NeuralAgent) and use your own subscriptions or API keys."],
  ["Account", "None for the desktop app. Sign in with Google or GitHub only to use the phone remote."],
  ["Dictation", "A local speech model, downloaded once when you turn dictation on. Verified on macOS."],
];

/** Before the manifest is here, and when it does not come: addresses that always answer with the newest build. */
const NEWEST: Record<string, string> = Object.fromEntries(KINDS.map((k) => [k.kind, `/download/latest/${k.kind}`]));

export function Download() {
  const rel = useRelease();
  const arch = useMacArch();
  const { latest, status, os } = rel;
  const kinds = listKinds(latest?.downloads ?? {});
  const ok = status === "ok" && !!latest && kinds.length > 0;
  const none = status === "ok" && !ok; // the server answered: there is no release at all
  const downloads = ok ? latest.downloads : NEWEST;
  const main = none ? null : primaryKind(os, arch, downloads);

  return (
    <SiteFrame current="/download/" get={(main && downloads[main]) ?? (os === "ios" ? "/app/" : "#all")}>
      <PageHead title="Get NeuralAgent." lead="Free and open source. It updates itself, and your agents keep working while it does." thing="half">
        <Primary rel={rel} main={main} downloads={downloads} none={none} />
        <Know rel={rel} main={main} arch={arch} downloads={downloads} none={none} file={ok && main ? fileName(downloads[main]!) : "NeuralAgent_*.AppImage"} />
      </PageHead>
      <Sheet className="dl">
        <Column id="terminal" className="dl-block" aria-labelledby="dl-term-h">
          <h2 id="dl-term-h" className="pg-h2">In Terminal</h2>
          <p className="lead dl-sublead">One line for macOS. It also spares you the question at the first start.</p>
          <div className="dl-cmd">
            <CommandLine command={INSTALL_CMD} />
          </div>
          <p className="pg-note">
            Picks Apple silicon or Intel, installs into /Applications, clears the quarantine flag and opens the app.{" "}
            <a href={SCRIPT_URL} target="_blank" rel="noopener noreferrer">Read the script first.</a>
          </p>
        </Column>

        {/* The list stands from the first paint: until the manifest is here (or when it does not come) its links go to
            /download/latest/<kind>, which always answers with the newest build. */}
        {!none && (
          <Column id="all" className="dl-block" aria-labelledby="dl-all-h">
            <h2 id="dl-all-h" className="pg-h2">Every build</h2>
            <p className="lead dl-sublead">{latest && ok ? `Version ${latest.version}, ${shortDate(latest.pub_date)}. ` : "The newest version. "}Straight from agent.neuralhub.dev.</p>
            <ul className="dl-rows">
              {(ok ? kinds : KINDS).map((k) => {
                const href = downloads[k.kind]!;
                const mine = main === k.kind || (k.os === os && os !== "other" && !main);
                return (
                  <li key={k.kind}>
                    <a className="dl-row" href={href} data-mine={mine ? "" : undefined}>
                      <span className="dl-row__name">{k.name}{mine && <em>Your system</em>}</span>
                      <span className="dl-row__detail">{k.detail}</span>
                      <code className="dl-row__file">{ok ? fileName(href) : ""}</code>
                      <span className="dl-row__go">Download</span>
                    </a>
                  </li>
                );
              })}
              <li>
                <a className="dl-row" href={WEB_REMOTE.href} data-mine={os === "ios" ? "" : undefined}>
                  <span className="dl-row__name">{WEB_REMOTE.name}{os === "ios" && <em>Your system</em>}</span>
                  <span className="dl-row__detail">{WEB_REMOTE.detail}</span>
                  <code className="dl-row__file">agent.neuralhub.dev/app/</code>
                  <span className="dl-row__go">Open</span>
                </a>
              </li>
            </ul>
            <p className="pg-note dl-stable">
              Scripts: <code className="pg-code">/download/latest/{"{kind}"}</code> always points at the newest build. Kinds:{" "}
              {KINDS.map((k, i) => (
                <span key={k.kind}>{i > 0 && ", "}<code className="pg-code">{k.kind}</code></span>
              ))}.
            </p>
          </Column>
        )}

        <FirstStart os={os} />

        <Column id="phone" className="dl-block" aria-labelledby="dl-phone-h">
          <h2 id="dl-phone-h" className="pg-h2">Connect your phone</h2>
          <p className="lead dl-sublead">Install the desktop app, then connect a phone: the Android app, or the web remote on an iPhone or in any browser.</p>
          <ol className="dl-ol">
            <li><b>Sign in</b> with Google or GitHub on the computer and on the phone. The first time, you ask for access and it is approved.</li>
            <li><b>Or scan the QR code</b> the computer shows. It also pins the computer&rsquo;s key, so a swapped key is noticed.</li>
            <li><b>Answer from anywhere.</b> Everything your agents show travels end-to-end encrypted. The relay passes sealed messages it cannot read. <a href="/security/">How it is sealed</a></li>
          </ol>
          <div className="pg-actions">
            <a className="pill pill--quiet" href="/demo/?view=phone">Try the phone app here</a>
            <a className="more" href="/app/">Open the web remote</a>
          </div>
        </Column>

        <Column id="more" className="dl-block dl-more" aria-label="More">
          <a href={latest ? `/changelog/#v${latest.version}` : "/changelog/"}><b>Release notes</b><span>{latest ? `What changed in ${latest.version}, and before.` : "What changed, release by release."}</span></a>
          <a href={GITHUB} target="_blank" rel="noopener noreferrer"><b>Source code</b><span>Open source under AGPL-3.0. Read it, fork it.</span></a>
          <a href={`mailto:${MAIL}`}><b>Contact</b><span>{MAIL}</span></a>
        </Column>
      </Sheet>
    </SiteFrame>
  );
}

function FirstStart({ os }: { os: Os }) {
  // The visitor's own system first, and open.
  const steps = [...STEPS].sort((a, b) => Number(b.os === os) - Number(a.os === os));
  return (
    <Column id="first-start" className="dl-block" aria-labelledby="dl-first-h">
      <h2 id="dl-first-h" className="pg-h2">The first start</h2>
      <p className="lead dl-sublead">The Mac app is not notarized by Apple and the Windows installer is not code-signed, so both systems ask once.</p>
      <div className="dl-first">
        {steps.map((s) => (
          <details key={s.os} className="ft-q dl-sys" open={s.os === os}>
            <summary>{s.title}{s.os === os && <em>Your system</em>}</summary>
            <div>
              <p className="pg-note">{s.note} {s.needs}</p>
              <ol>{s.steps.map((t, j) => <li key={j}>{t}</li>)}</ol>
            </div>
          </details>
        ))}
      </div>
      <dl className="dl-list" id="needs">
        {NEEDS.map(([k, v]) => (
          <div key={k}><dt>{k}</dt><dd>{v}</dd></div>
        ))}
      </dl>
    </Column>
  );
}

/** The visitor's own download. The button works before the release server has answered and when it never does. */
function Primary({ rel, main, downloads, none }: { rel: Rel; main: string | null; downloads: Record<string, string>; none: boolean }) {
  const { os, phone } = rel;
  const href = main ? downloads[main] : undefined;
  // On a phone the address goes to the computer first: that is where NeuralAgent runs.
  const quiet = phone ? " pill--quiet" : "";
  return (
    <div className="actions">
      {phone && <SendToComputer />}
      {os === "ios" || (!href && none) ? (
        <a className={`pill${quiet}`} href="/app/">Open the web remote</a>
      ) : href ? (
        <a className={`pill dl-get${quiet}`} href={href}>{os === "android" ? "Get the Android app" : `Download for ${rel.osLabel}`}</a>
      ) : (
        // An unknown system, or no script: every build is one press away.
        <a className="pill dl-get" href="#all">{os === "other" ? "Download" : "See every build"}</a>
      )}
      <a className="pill pill--quiet" href={phone ? "/demo/?view=phone" : "/demo/"}>Try it in your browser</a>
    </div>
  );
}

/** What the button brings, in one line (without the release server only the version and the date are missing), and what the system asks. */
function Know({ rel, main, arch, downloads, none, file }: { rel: Rel; main: string | null; arch: MacArch; downloads: Record<string, string>; none: boolean; file: string }) {
  const { latest, os } = rel;
  const kind = KINDS.find((k) => k.kind === main);
  const otherMac = main === "mac" ? "mac-intel" : main === "mac-intel" ? "mac" : null;
  // Only Chromium can tell the two kinds of Mac apart.
  const other = otherMac && downloads[otherMac] && (arch === "unknown" || main === "mac-intel") ? otherMac : null;
  const say = hint(os, main, file);
  return (
    <div className="dl-know">
      {(os !== "ios" || latest) && <p>
        <b>{none ? "No builds are published yet." : latest ? `Version ${latest.version}, ${shortDate(latest.pub_date)}.` : "The newest version."}</b>{" "}
        {none ? "The web remote runs in any browser." : kind ? `${kind.detail.replace(" \u00b7 ", ", ")}.` : os === "ios" ? null : "For macOS, Windows, Linux and Android."}
        {other && <> <a href={downloads[other]}>{other === "mac-intel" ? "Get it for an Intel Mac" : "Get it for Apple silicon"}</a></>}
      </p>}
      {say && <p>{say}</p>}
    </div>
  );
}

function hint(os: Os, main: string | null, file: string): ReactNode {
  if (os === "linux" && main) return main === "linux" ? <>Make it executable and start it: <code>chmod +x {file} && ./{file}</code></> : <>Install it with <code>{DEB_HINT}</code></>;
  if (os === "windows" && main) return <>Not code-signed yet, so SmartScreen asks once: choose <B>More info</B>, then <B>Run anyway</B>.</>;
  if (os === "android" && main) return <>Android asks once to allow installs from your browser. The app tells you when a newer APK is out.</>;
  if (os === "ios") return <>There is no App Store build. In Safari, open the web remote, tap Share, then <B>Add to Home Screen</B>.</>;
  return null;
}
