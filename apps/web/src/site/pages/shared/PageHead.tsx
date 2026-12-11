// The head every sub-page starts with: a large title, a lead, optional actions. Calm, left-aligned, generous air.
import "./shared.css";
import type { ReactNode } from "react";

export function PageHead({ title, lead, children, id }: { title: ReactNode; lead?: ReactNode; children?: ReactNode; id?: string }) {
  return (
    <header className="pg-head" id={id}>
      <h1 className="pg-title">{title}</h1>
      {lead && <p className="pg-lead">{lead}</p>}
      {children && <div className="pg-actions">{children}</div>}
    </header>
  );
}

/** A column of the page: the page's own gutters and widest line. */
export function Column({ children, className, ...rest }: { children: ReactNode; className?: string } & React.HTMLAttributes<HTMLElement>) {
  return (
    <section {...rest} className={`pg-col${className ? ` ${className}` : ""}`}>
      {children}
    </section>
  );
}
