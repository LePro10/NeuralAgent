// /download/: the visitor's own build first (version and date from /api/releases/latest), every other build, the Terminal
// command, the first start per system, what you need, the phone remote. States of the manifest: loading, ok, offline, empty.
import "./download.css";
import type { ReactNode } from "react";
import { ButtonLink, CommandLine, Skeleton } from "fluid-goo";
import { GITHUB, INSTALL_CMD, MAIL } from "../../content";
import { SiteFrame } from "../../frame/SiteFrame";
import { shortDate, useRelease, type Os } from "../../ui/release";
import { Column, PageHead } from "../shared/PageHead";
import { SendToComputer } from "./SendToComputer";
import { fileName, KINDS, listKinds, primaryKind, useMacArch, WEB_REMOTE, type MacArch } from "./platforms";

type Rel = ReturnType<typeof useRelease>;
const DEB_HINT = "sudo apt install ./NeuralAgent_*.deb";
const SCRIPT_URL = `${GITHUB}/blob/main/apps/web/public/install.sh`;

/** A button label as the system shows it. */
const B = ({ children }: { children: ReactNode }) => <b className="dl-b">{children}</b>;

const STEPS: { os: Os; title: string; note: string; steps: ReactNode[] }[] = [
  {
    os: "mac", title: "macOS", note: "The app is not notarized by Apple yet.",
    steps: [
      <>Install with the Terminal command above: no prompt at all. Or open the .dmg and drag NeuralAgent to Applications.</>,
      <>If macOS refuses the first start, open System Settings, then Privacy &amp; Security, scroll down and choose <B>Open Anyway</B>.</>,
      <>From then on the app updates itself.</>,
    ],
  },
  {
    os: "windows", title: "Windows", note: "The installer is not code-signed yet.",
    steps: [<>Run the setup .exe.</>, <>If SmartScreen says Windows protected your PC, choose <B>More info</B>, then <B>Run anyway</B>.</>],
  },
  {
    os: "linux", title: "Linux", note: "AppImage or .deb, built automatically.",
    steps: [
      <>AppImage: make it executable with <code className="pg-code">chmod +x</code>, then start it.</>,
      <>Debian or Ubuntu: install the .deb with <code className="pg-code">sudo apt install ./file.deb</code>.</>,
    ],
  },
  {
    os: "android", title: "Android", note: "A signed APK, installed from your browser.",
    steps: [<>Open the download on the phone. When Android asks, allow installs from your browser.</>, <>The app tells you when a newer APK is out.</>],
  },
  {
    os: "ios", title: "iPhone", note: "No App Store build: the web remote is the app.",
    steps: [
      <>Open <a href="/app/">agent.neuralhub.dev/app</a> in Safari.</>,
      <>Tap Share, then <B>Add to Home Screen</B>.</>,
      <>Open it from the Home Screen. Notifications work from there.</>,
    ],
  },
];

const NEEDS: [string, ReactNode][] = [
  ["macOS", "macOS 12 or later, Apple silicon and Intel. The daily-driven build."],
  ["Windows", "64-bit Windows. Built automatically, not tested by hand yet."],
  ["Linux", "x86_64, as an AppImage or a .deb. Built automatically, not tested by hand yet."],
  ["Android", "Android 7.0 or later. Tested in an emulator; real-device checks are still pending."],
  ["iPhone", "Safari with Add to Home Screen, through the web remote. No App Store build."],
  ["Agents", "The coding agents are installed separately (one click inside NeuralAgent) and use your own subscriptions or API keys."],
  ["Account", "None for the desktop app. Sign in with Google or GitHub only to use the phone remote."],
  ["Dictation", "A local speech model, downloaded once when you turn dictation on. Verified on macOS."],
];

export function Download() {
  const rel = useRelease();
  const arch = useMacArch();
  const { latest, status, os } = rel;
  const downloads = latest?.downloads ?? {};
  const kinds = listKinds(downloads);
  const ok = status === "ok" && !!latest && kinds.length > 0;
  const main = ok ? primaryKind(os, arch, downloads) : null;

  return (
    <SiteFrame current="/download/">
      <main id="main" className="dl">
        <PageHead title="Download NeuralAgent." lead="Free and open source. It updates itself, and your agents keep running while it does.">
          {status === "loading" ? <Pending /> : ok ? <Primary rel={rel} main={main} arch={arch} /> : <Unavailable empty={status === "ok"} />}
        </PageHead>

        {ok && latest && (
          <Column id="all" className="dl-block" aria-labelledby="dl-all-h">
            <h2 id="dl-all-h" className="pg-h2">Every build.</h2>
            <p className="pg-lead dl-sublead">Version {latest.version}, {shortDate(latest.pub_date)}. Straight from agent.neuralhub.dev.</p>
            <ul className="dl-rows">
              {kinds.map((k) => {
                const href = latest.downloads[k.kind]!;
                const mine = main === k.kind || (k.os === os && os !== "other" && !main);
                return (
                  <li key={k.kind}>
                    <a className="dl-row" href={href} data-mine={mine ? "" : undefined}>
                      <span className="dl-row__name">{k.name}{mine && <em>Your system</em>}</span>
                      <span className="dl-row__detail">{k.detail}</span>
                      <code className="dl-row__file">{fileName(href)}</code>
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

        <Column id="terminal" className="dl-block" aria-labelledby="dl-term-h">
          <h2 id="dl-term-h" className="pg-h2">Or in Terminal.</h2>
          <p className="pg-lead dl-sublead">On macOS, without the security prompt.</p>
          <div className="dl-cmd">
            <CommandLine command={INSTALL_CMD} />
          </div>
          <p className="pg-note">
            Picks Apple silicon or Intel, installs into /Applications, clears the quarantine flag and opens the app.{" "}
            <a href={SCRIPT_URL} target="_blank" rel="noopener noreferrer">Read the script first.</a>
          </p>
        </Column>

        <FirstStart os={os} />

        <Column id="needs" className="dl-block" aria-labelledby="dl-needs-h">
          <h2 id="dl-needs-h" className="pg-h2">What you need.</h2>
          <dl className="dl-list">
            {NEEDS.map(([k, v]) => (
              <div key={k}><dt>{k}</dt><dd>{v}</dd></div>
            ))}
          </dl>
        </Column>

        <Column id="phone" className="dl-block" aria-labelledby="dl-phone-h">
          <h2 id="dl-phone-h" className="pg-h2">Your phone is the remote.</h2>
          <p className="pg-lead dl-sublead">Install the desktop app, then connect a phone: the Android app, or the web remote on an iPhone or in any browser.</p>
          <ol className="dl-ol">
            <li><b>Sign in</b> with Google or GitHub on the computer and on the phone. The first time, you ask for access and it is approved.</li>
            <li><b>Or scan the QR code</b> the computer shows. It also pins the computer&rsquo;s key, so a swapped key is noticed.</li>
            <li><b>Answer from anywhere.</b> Everything your agents show travels end-to-end encrypted. The relay passes sealed messages it cannot read. <a href="/security/">How it is sealed</a></li>
          </ol>
          <div className="pg-actions">
            <ButtonLink size="md" variant="soft" href="/demo/?view=phone">Try the phone app live</ButtonLink>
            <ButtonLink size="md" variant="plain" href="/app/">Open the web remote</ButtonLink>
          </div>
        </Column>

        <Column id="more" className="dl-block dl-more" aria-label="More">
          <a href={latest ? `/changelog/#v${latest.version}` : "/changelog/"}><b>Release notes</b><span>{latest ? `What changed in ${latest.version}, and before.` : "What changed, release by release."}</span></a>
          <a href={GITHUB} target="_blank" rel="noopener noreferrer"><b>Source code</b><span>Open source under AGPL-3.0. Read it, fork it.</span></a>
          <a href={`mailto:${MAIL}`}><b>Contact</b><span>{MAIL}</span></a>
        </Column>
      </main>
    </SiteFrame>
  );
}

function FirstStart({ os }: { os: Os }) {
  // The visitor's own system first.
  const steps = [...STEPS].sort((a, b) => Number(b.os === os) - Number(a.os === os));
  return (
    <Column id="first-start" className="dl-block" aria-labelledby="dl-first-h">
      <h2 id="dl-first-h" className="pg-h2">The first start.</h2>
      <p className="pg-lead dl-sublead">The Mac app is not notarized by Apple and the Windows installer is not code-signed, so both systems ask once. This is what you will see.</p>
      <div className="dl-first">
        {steps.map((s) => (
          <section key={s.os} className="dl-sys" data-mine={s.os === os ? "" : undefined} aria-labelledby={`dl-sys-${s.os}`}>
            <div>
              <h3 id={`dl-sys-${s.os}`}>{s.title}{s.os === os && <em>Your system</em>}</h3>
              <p className="pg-note">{s.note}</p>
            </div>
            <ol>{s.steps.map((t, j) => <li key={j}>{t}</li>)}</ol>
          </section>
        ))}
      </div>
    </Column>
  );
}

/** Same shape as the loaded state, so the page does not jump when the manifest arrives. */
function Pending() {
  return (
    <div className="dl-main" aria-busy="true">
      <span className="dl-sr" role="status">Checking the latest release…</span>
      <Skeleton width={240} height={48} shape="block" style={{ borderRadius: "var(--fg-radius-full)" }} />
      <Skeleton width={280} height={14} />
    </div>
  );
}

/** The release server did not answer (`empty` false) or it answered with no builds (`empty` true). Only real alternatives. */
function Unavailable({ empty }: { empty: boolean }) {
  return (
    <div className="dl-main" role="alert">
      <p className="dl-state">{empty ? "No builds are published yet." : "The release server did not answer."}</p>
      <p className="pg-note dl-small">
        {empty ? "Builds appear here as soon as a release is published. Meanwhile the web remote runs in any browser." : "Check your connection and try again. Until the list loads, these links still work."}
      </p>
      {!empty && (
        <ul className="dl-chips">
          {KINDS.map((k) => (
            <li key={k.kind}>
              <a href={`/download/latest/${k.kind}`}>{k.name} <span>{k.detail.split(" · ")[0]!.replace(", Android 7.0 or later", "")}</span></a>
            </li>
          ))}
        </ul>
      )}
      <div className="dl-btns">
        {!empty && <ButtonLink size="lg" href={location.pathname} onClick={(e) => { e.preventDefault(); location.reload(); }}>Try again</ButtonLink>}
        <ButtonLink size="lg" variant="glass" href="/app/">Open the web remote</ButtonLink>
      </div>
    </div>
  );
}

/** The visitor's own download, with the one thing they need to know before the first start. */
function Primary({ rel, main, arch }: { rel: Rel; main: string | null; arch: MacArch }) {
  const { latest, os, phone } = rel;
  const downloads = latest!.downloads;
  const kind = KINDS.find((k) => k.kind === main);
  const href = main ? downloads[main] : undefined;
  const file = href ? fileName(href) : "";
  const otherMac = main === "mac" ? "mac-intel" : main === "mac-intel" ? "mac" : null;
  const label = os === "android" ? "Get the Android app" : `Download for ${rel.osLabel}`;
  const facts = [`Version ${latest!.version}`, shortDate(latest!.pub_date), kind?.detail].filter(Boolean).join(" · ");

  let hint: ReactNode = null;
  if (os === "mac" && main) hint = <>Not notarized yet: the Terminal command below installs it without the macOS prompt.</>;
  else if (os === "linux" && main) hint = main === "linux" ? <>Make it executable and start it: <code className="pg-code">chmod +x {file} && ./{file}</code></> : <>Install it with <code className="pg-code">{DEB_HINT}</code></>;
  else if (os === "windows" && main) hint = <>Not code-signed yet, so SmartScreen asks once: choose <B>More info</B>, then <B>Run anyway</B>.</>;
  else if (os === "android" && main) hint = <>Android asks once to allow installs from your browser. The app tells you when a newer APK is out.</>;
  else if (os === "ios") hint = <>There is no App Store build. In Safari, open the web remote, tap Share, then <B>Add to Home Screen</B>.</>;

  return (
    <div className="dl-main">
      <div className="dl-btns">
        {os === "ios" ? (
          <ButtonLink size="lg" href="/app/">Open the web remote</ButtonLink>
        ) : href && kind ? (
          <ButtonLink size="lg" href={href}>{label}</ButtonLink>
        ) : null}
        {phone && <SendToComputer />}
        <ButtonLink size="lg" variant="glass" href={phone ? "/demo/?view=phone" : "/demo/"}>Try it live</ButtonLink>
      </div>
      {href && kind ? (
        <p className="pg-note dl-small">{facts}{file && <> · <span className="dl-file">{file}</span></>}</p>
      ) : os === "ios" ? null : (
        <p className="pg-note dl-small">{os === "other" ? "Pick your system below." : `No ${rel.osLabel} build in this release.`} Every build is listed under the fold.</p>
      )}
      {otherMac && downloads[otherMac] && (
        <p className="pg-note dl-small">
          {otherMac === "mac-intel" ? "Intel Mac? " : "Apple silicon Mac? "}
          <a href={downloads[otherMac]}>Get the {otherMac === "mac-intel" ? "Intel" : "Apple silicon"} build</a>.
          {arch === "unknown" && " Browsers cannot tell the two apart."}
        </p>
      )}
      {hint && <p className="pg-note dl-small">{hint}</p>}
    </div>
  );
}
