// 404: the window at night, and nothing in it. Like every page on the frame. The closest known page is guessed; the footer has all the others.
import { useEffect, useMemo, useState } from "react";
import { SiteFrame } from "../../frame/SiteFrame";
import { PageHead } from "../shared/PageHead";

const PAGES = ["/features/", "/security/", "/download/", "/changelog/", "/demo/", "/privacy/", "/terms/", "/imprint/", "/app/"];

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
function guess(path: string): string | null {
  const word = (path.split("/").filter(Boolean)[0] ?? "").toLowerCase().replace(/\.(html?|php)$/, "").replace(/[-_]/g, "");
  if (word.length < 3) return null;
  let best: { href: string; d: number } | null = null;
  for (const href of PAGES) {
    const name = href.replace(/\//g, "");
    const d = word.startsWith(name) || name.startsWith(word) ? 1 : distance(word, name);
    if (d <= Math.max(1, Math.floor(name.length / 4)) && (!best || d < best.d)) best = { href, d };
  }
  return best?.href ?? null;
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

  return (
    <SiteFrame current="/404" className="nf">
      <PageHead
        title="Nothing here but the view."
        lead={
          near ? (
            <>
              There is no page <b>{path}</b>. Did you mean <a href={near}>{near}</a>?
            </>
          ) : (
            "The address has a typo, or the page is gone."
          )
        }
      >
        <a className="pill" href="/">Back to the start</a>
        <a className="pill pill--quiet" href="/demo/">Try it in your browser</a>
      </PageHead>
    </SiteFrame>
  );
}
