// /imprint/, /privacy/, /terms/: a calm, well-set document. The wording is in content.tsx and stays as it is.
import "./legal.css";
import { useEffect, useState } from "react";
import { SiteFrame } from "../../frame/SiteFrame";
import { Column, PageHead } from "../shared/PageHead";
import { DOCS, ORDER, slugOf, UPDATED, type Doc } from "./content";

/** The section (by id) in the reading band of the viewport, for the contents column. */
function useActive(ids: string[]): string | null {
  const [active, setActive] = useState<string | null>(null);
  const key = ids.join("|");
  useEffect(() => {
    const els = ids.map((id) => document.getElementById(id)).filter((e): e is HTMLElement => !!e);
    if (!els.length || typeof IntersectionObserver === "undefined") return;
    const live = new Set<string>();
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) (e.isIntersecting ? live.add(e.target.id) : live.delete(e.target.id));
        setActive(els.find((e) => live.has(e.id))?.id ?? null);
      },
      { rootMargin: "-20% 0px -70% 0px" },
    );
    els.forEach((e) => io.observe(e));
    return () => io.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return active;
}

export function Legal({ page }: { page: string }) {
  const doc: Doc = DOCS[page as Doc["slug"]] ?? DOCS.imprint;
  const sections = doc.sections.map((s) => ({ ...s, id: slugOf(s.title) }));
  const active = useActive(sections.map((s) => s.id));

  return (
    <SiteFrame current={`/${doc.slug}/`}>
      <main id="main" className="lg">
        <PageHead title={doc.title} lead={doc.blurb}>
          <nav className="lg-docs" aria-label="Legal documents">
            {ORDER.map((slug) => (
              <a key={slug} href={`/${slug}/`} aria-current={slug === doc.slug ? "page" : undefined}>
                {DOCS[slug].title}
              </a>
            ))}
          </nav>
          <p className="pg-note lg-updated">Last updated <time dateTime="2026-12-22">{UPDATED}</time></p>
        </PageHead>

        <Column className="lg-layout">
          {sections.length > 3 && (
            <>
              <details className="lg-jump">
                <summary>On this page</summary>
                <ol>
                  {sections.map((s) => (
                    <li key={s.id}><a href={`#${s.id}`}>{s.title}</a></li>
                  ))}
                </ol>
              </details>
              <nav className="lg-toc" aria-label="On this page">
                <ol>
                  {sections.map((s) => (
                    <li key={s.id}>
                      <a href={`#${s.id}`} aria-current={active === s.id ? "location" : undefined}>{s.title}</a>
                    </li>
                  ))}
                </ol>
              </nav>
            </>
          )}
          <article className="lg-doc">
            {sections.map((s) => (
              <section key={s.id} id={s.id} className="lg-sec" aria-labelledby={`${s.id}-h`}>
                <h2 id={`${s.id}-h`}><a href={`#${s.id}`}>{s.title}</a></h2>
                <div className="lg-prose">{s.body}</div>
              </section>
            ))}
          </article>
        </Column>
      </main>
    </SiteFrame>
  );
}
