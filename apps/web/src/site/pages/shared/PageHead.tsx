// The head every page starts with, in the sky like the start page's words: a title, a line under it, what can be done here. What there
// is to read follows on a <Sheet> (frame/Place.tsx), in parts (`Column`).
import type { HTMLAttributes, ReactNode } from "react";

export function PageHead({ title, lead, children }: { title: ReactNode; lead?: ReactNode; children?: ReactNode }) {
  return (
    <header className="pg-head edge">
      <h1>{title}</h1>
      {lead && <p className="lead">{lead}</p>}
      {children && <div className="pg-actions">{children}</div>}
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
