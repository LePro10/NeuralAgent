// The head every page starts with, set like the start page's screens: the words on the left (a title, a line under it, what can be done
// here), the window on the right with what the page is about (`thing`, frame/Things.tsx). Without a thing the window is the view and nothing
// else (404); a page that is only read has a `small` one. What there is to read follows on a <Sheet> (frame/Place.tsx), in parts (`Column`).
import type { HTMLAttributes, ReactNode } from "react";
import { Pane } from "../../frame/Place";
import { ThingPane, type ThingName } from "../../frame/Things";

export function PageHead({ title, lead, children, thing, small }: { title: ReactNode; lead?: ReactNode; children?: ReactNode; thing?: ThingName; small?: boolean }) {
  const sizes = small ? "480px" : "(min-width: 900px) 85vw, 160vw";
  return (
    <header className={`pg-head edge${small ? " pg-head--small" : ""}`}>
      <div className="pg-words">
        <h1>{title}</h1>
        {lead && <p className="lead">{lead}</p>}
        {children && <div className="pg-actions">{children}</div>}
      </div>
      {thing ? <ThingPane name={thing} className="pane--first" first sizes={sizes} /> : <Pane className="pane--first" first sizes={sizes} />}
    </header>
  );
}

/** A part of the sheet. */
export function Column({ children, className, ...rest }: { children: ReactNode; className?: string } & HTMLAttributes<HTMLElement>) {
  return (
    <section {...rest} className={`pg-col edge${className ? ` ${className}` : ""}`}>
      {children}
    </section>
  );
}
