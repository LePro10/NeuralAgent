// 404 on the frame, like every page. The closest known page is guessed, a few real links follow. Nothing animates.
import { useEffect, useMemo, useState } from "react";
import { SiteFrame } from "../../frame/SiteFrame";
import { PageHead } from "../shared/PageHead";

interface Hit { href: string; label: string; note: string }
const BASE: Hit[] = [
  { href: "/features/", label: "Features", note: "what it does" },
  { href: "/security/", label: "Security", note: "what stays on your computer" },
  { href: "/download/", label: "Download", note: "macOS, Windows, Linux, Android" },
  { href: "/changelog/", label: "Changelog", note: "every release in plain words" },
];
/** Pages that exist but are not in the four suggestions: still worth a guess. */
const EXTRA: Hit[] = [
  { href: "/demo/", label: "Live demo", note: "the real app, in your browser" },
  { href: "/privacy/", label: "Privacy", note: "what we do with data" },
  { href: "/terms/", label: "Terms", note: "the rules" },
  { href: "/imprint/", label: "Imprint", note: "who runs this" },
  { href: "/app/", label: "Web remote", note: "your agents, from a browser" },
];

/** Edit distance, small strings only. */
function distance(a: string, b: string): number {
  const row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0]!;
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = row[j]!;
      row[j] = Math.min(row[j]! + 1, row[j - 1]! + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = tmp;
    }
  }
  return row[b.length]!;
}

/** The known page the path most likely meant (`/downlaod`, `/change-log`, `/demo.html`), or null. */
function guess(path: string): Hit | null {
  const word = (path.split("/").filter(Boolean)[0] ?? "").toLowerCase().replace(/\.(html?|php)$/, "").replace(/[-_]/g, "");
  if (word.length < 3) return null;
  let best: { hit: Hit; d: number } | null = null;
  for (const hit of [...BASE, ...EXTRA]) {
    const name = hit.href.replace(/\//g, "");
    if (!name) continue; // "/" has no name to mistype
    const d = word.startsWith(name) || name.startsWith(word) ? 1 : distance(word, name);
    if (d <= Math.max(1, Math.floor(name.length / 4)) && (!best || d < best.d)) best = { hit, d };
  }
  return best?.hit ?? null;
}

const shorten = (s: string) => (s.length > 64 ? `${s.slice(0, 61)}…` : s);

function decodeSafe(s: string) {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

export function NotFound() {
  // The page is one HTML file for every wrong address: what was asked for is known in the browser only.
  const [at, setAt] = useState("");
  useEffect(() => setAt(location.pathname), []);
  const path = shorten(decodeSafe(at));
  const near = useMemo(() => guess(at), [at]);
  const links = useMemo(() => [...BASE, ...EXTRA].filter((h) => h.href !== near?.href).slice(0, near ? 3 : 4), [near]);

  return (
    <SiteFrame current="/404">
      <>
        <PageHead
          title="Nothing here."
          lead={
            near ? (
              <>
                There is no page <b>{path}</b>. Did you mean <a href={near.href}>{near.href}</a>?
              </>
            ) : (
              "The address has a typo, or the page is gone."
            )
          }
        >
          <a className="pill" href="/">
            Back to the start
          </a>
          <a className="pill pill--quiet" href="/demo/">
            Try the app here
          </a>
        </PageHead>
        <nav className="pg-col edge nf-links" aria-label="Where to go instead">
          {links.map((h) => (
            <a key={h.href} href={h.href}>
              <b>{h.label}</b>
              <span>{h.note}</span>
            </a>
          ))}
        </nav>
      </>
    </SiteFrame>
  );
}
