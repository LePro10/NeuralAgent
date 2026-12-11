// The questions, from the one source (content/faq.ts) that also feeds the static JSON-LD in index.html.
import type { ReactNode } from "react";
import { Accordion } from "fluid-goo";
import { LANDING_FAQ as FAQ } from "../content/faq";
import "./questions.css";

/** `code` and [text](href) in an answer. */
function rich(text: string): ReactNode[] {
  return text.split(/(\[[^\]]+\]\([^)]+\)|`[^`]+`)/g).map((p, i) => {
    const link = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(p);
    if (link) {
      const ext = /^https?:/.test(link[2]!);
      return (
        <a key={i} href={link[2]} {...(ext ? { target: "_blank", rel: "noopener noreferrer" } : {})}>
          {link[1]}
        </a>
      );
    }
    if (p.startsWith("`")) return <code key={i}>{p.slice(1, -1)}</code>;
    return p;
  });
}

export function Questions() {
  return (
    <section id="faq" className="lp-block qs" aria-labelledby="faq-title">
      <div className="lp-head lp-head--center">
        <h2 id="faq-title" className="lp-h2">
          Questions.
        </h2>
      </div>
      <div className="qs__list">
        <Accordion type="single" items={FAQ.map((f, i) => ({ id: `q${i}`, title: f.q, content: <p className="qs__a">{rich(f.a)}</p> }))} />
      </div>
    </section>
  );
}
