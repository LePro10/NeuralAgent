// /imprint/, /privacy/, /terms/: a calm, well-set document. The wording is in content.tsx and stays as it is.
import { SiteFrame } from "../../frame/SiteFrame";
import { Column, PageHead } from "../shared/PageHead";
import { DOCS, ORDER, slugOf, UPDATED, type Doc } from "./content";

export function Legal({ page }: { page: string }) {
  const doc: Doc = DOCS[page as Doc["slug"]] ?? DOCS.imprint;
  const sections = doc.sections.map((s) => ({ ...s, id: slugOf(s.title) }));

  return (
    <SiteFrame current={`/${doc.slug}/`}>
      <div className="lg">
        <PageHead title={doc.title} lead={doc.blurb}>
          <nav className="lg-docs" aria-label="Legal documents">
            {ORDER.map((slug) => (
              <a key={slug} href={`/${slug}/`} aria-current={slug === doc.slug ? "page" : undefined}>
                {DOCS[slug].title}
              </a>
            ))}
          </nav>
          <p className="pg-note lg-updated">Last updated <time dateTime="2026-11-01">{UPDATED}</time></p>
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
                      <a href={`#${s.id}`}>{s.title}</a>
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
      </div>
    </SiteFrame>
  );
}
