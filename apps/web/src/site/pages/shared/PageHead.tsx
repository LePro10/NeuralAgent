// The head every page starts with, set like the start page's screens: the words on the left (a title, a line under it, what can be done
// here), the window on the right. What stands in the window is `inside`; without it the window is the view and nothing else. What there is
// to read follows on a <Sheet> (frame/Place.tsx), in parts (`Column`).
import type { HTMLAttributes, ReactNode } from "react";
import { Pane } from "../../frame/Place";

export function PageHead({ title, lead, children, inside }: { title: ReactNode; lead?: ReactNode; children?: ReactNode; inside?: ReactNode }) {
  return (
    <header className="pg-head edge">
      <div className="pg-words">
        <h1>{title}</h1>
        {lead && <p className="lead">{lead}</p>}
        {children && <div className="pg-actions">{children}</div>}
      </div>
      <Pane className="pane--first" first sizes="(min-width: 900px) 70vw, 130vw">{inside}</Pane>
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
