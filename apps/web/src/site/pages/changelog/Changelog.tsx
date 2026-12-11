// /changelog/: every release in plain words, from CHANGELOG.md (virtual:changelog). The kit's Changelog on its rail: the newest
// release open, older ones folded, an anchor per release (#v0.7.0; the older #0.7.0, #v0-7-0 and #next still work).
import "./changelog.css";
import { useEffect, useMemo, useState } from "react";
import { ButtonLink, Changelog as Releases, type ChangelogRelease } from "fluid-goo";
import { SiteFrame } from "../../frame/SiteFrame";
import { shortDate, useRelease } from "../../ui/release";
import { Column, PageHead } from "../shared/PageHead";
import { Inline } from "./Inline";
import { fromHash, idOf, latest, list, next, type Release } from "./model";

const KIND: Record<string, string> = { New: "new", Improved: "improved", Fixed: "fixed" };

function toRelease(r: Release): ChangelogRelease {
  const id = idOf(r);
  return {
    id,
    version: r.unreleased ? "Next" : r.version,
    date: r.unreleased ? undefined : r.date ?? undefined,
    status: r.unreleased ? "upcoming" : "released",
    title: r.unreleased ? "In the works" : undefined,
    summary: r.summary ? <Inline text={r.summary} /> : undefined,
    changes: r.groups.flatMap((g) => g.items.map((text) => ({ kind: KIND[g.title] ?? "improved", text: <Inline text={text} /> }))),
  };
}

export function Changelog() {
  const { cta, phone, status } = useRelease();
  const releases = useMemo(() => list.map(toRelease), []);
  const [open, setOpen] = useState<string[]>(() => {
    const hit = fromHash(location.hash);
    return [...new Set([latest ? idOf(latest) : "", hit ?? ""].filter(Boolean))];
  });

  // A hash (also the older forms) opens its release and scrolls there once the page is in.
  useEffect(() => {
    const go = () => {
      const hit = fromHash(location.hash);
      if (!hit) return;
      setOpen((o) => (o.includes(hit) ? o : [...o, hit]));
      const reveal = () => document.getElementById(hit)?.scrollIntoView({ block: "start", behavior: "auto" });
      requestAnimationFrame(() => {
        reveal();
        setTimeout(reveal, 350);
      });
    };
    go();
    addEventListener("hashchange", go);
    return () => removeEventListener("hashchange", go);
  }, []);

  return (
    <SiteFrame current="/changelog/">
      <main id="main" className="cl">
        <PageHead
          title="What’s new."
          lead="Every release in plain words. The app updates itself and shows these notes when a new version is ready. Your agents keep running while it does."
        >
          {latest && (
            <>
              <ButtonLink size="lg" href={status === "ok" && !phone ? cta.href : "/download/"}>
                {status === "ok" && !phone ? cta.label : "Download"}
              </ButtonLink>
              <p className="pg-note cl-latest">
                Latest: {latest.version}{latest.date ? `, ${shortDate(latest.date)}` : ""}
                {next && <> · <a href="#next">What comes next</a></>}
              </p>
            </>
          )}
        </PageHead>
        <Column className="cl-list">
          <Releases
            releases={releases}
            collapsible
            expanded={open}
            onExpandedChange={setOpen}
            anchors={(r) => r.id}
            headingLevel={2}
            aria-label="Release notes"
          />
        </Column>
      </main>
    </SiteFrame>
  );
}
