// /changelog/: every release in plain words, from CHANGELOG.md (virtual:changelog). The newest release is open and digestible
// (each group shows its first few lines, "Show all N" for the rest); older releases are rows that open in place.
// Anchors: #v0.7.0 (the older #0.7.0, #v0-7-0 and #next still work).
import "./changelog.css";
import { useEffect, useState } from "react";
import { ButtonLink } from "fluid-goo";
import { SiteFrame } from "../../frame/SiteFrame";
import { shortDate, useRelease } from "../../ui/release";
import { Column, PageHead } from "../shared/PageHead";
import { Inline } from "./Inline";
import { autoTitle, count, fromHash, groupMeta, idOf, latest, list, next, type Release } from "./model";

const PREVIEW = 3;

function Groups({ r }: { r: Release }) {
  const id = idOf(r);
  return (
    <div className="cl-groups">
      {r.groups.filter((g) => g.items.length).map((g) => {
        const rest = g.items.slice(PREVIEW);
        return (
          <section key={g.title} className="cl-group" aria-labelledby={`${id}-${g.title}`}>
            <h3 id={`${id}-${g.title}`}>{groupMeta(g.title).label}<span>{g.items.length}</span></h3>
            <ul>
              {g.items.slice(0, PREVIEW).map((t) => <li key={t}><Inline text={t} /></li>)}
            </ul>
            {rest.length > 0 && (
              <details className="cl-more">
                <summary>Show all {g.items.length}</summary>
                <ul>{rest.map((t) => <li key={t}><Inline text={t} /></li>)}</ul>
              </details>
            )}
          </section>
        );
      })}
    </div>
  );
}

function Entry({ r, open, onToggle }: { r: Release; open: boolean; onToggle: (open: boolean) => void }) {
  const id = idOf(r);
  return (
    <li id={id} className="cl-rel" data-latest={r === latest ? "" : undefined}>
      <details open={open} onToggle={(e) => onToggle((e.currentTarget as HTMLDetailsElement).open)}>
        <summary>
          <span className="cl-ver">{r.unreleased ? "Next" : r.version}</span>
          <span className="cl-date">
            {r.unreleased ? "In the works" : r.date ? <time dateTime={r.date}>{shortDate(r.date)}</time> : null}
            {r === latest && <em>Latest</em>}
          </span>
          <span className="cl-sum">{r.summary ? <Inline text={r.summary} /> : autoTitle(r)}</span>
          <span className="cl-count">{count(r)} changes</span>
        </summary>
        <Groups r={r} />
      </details>
    </li>
  );
}

export function Changelog() {
  const { cta, phone, status } = useRelease();
  const [open, setOpen] = useState<Set<string>>(() => {
    const s = new Set<string>(latest ? [idOf(latest)] : []);
    const hit = fromHash(location.hash);
    if (hit) s.add(hit);
    return s;
  });

  // A hash (also the older forms) opens its release and scrolls there once the page is in.
  useEffect(() => {
    const go = () => {
      const hit = fromHash(location.hash);
      if (!hit) return;
      setOpen((o) => (o.has(hit) ? o : new Set(o).add(hit)));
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

  const toggle = (id: string) => (o: boolean) =>
    setOpen((s) => {
      if (s.has(id) === o) return s;
      const n = new Set(s);
      if (o) n.add(id);
      else n.delete(id);
      return n;
    });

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
          <ol aria-label="Release notes">
            {list.map((r) => (
              <Entry key={idOf(r)} r={r} open={open.has(idOf(r))} onToggle={toggle(idOf(r))} />
            ))}
          </ol>
        </Column>
      </main>
    </SiteFrame>
  );
}
