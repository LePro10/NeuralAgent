// The head every sub-page starts with: it stands on the same lake as the landing, the header floats over it. A large title, a
// lead, optional actions, and a picture of the app that stands half on the lake and half on the page.
import "./shared.css";
import type { ReactNode } from "react";

export function PageHead({ title, lead, children, picture, id }: { title: ReactNode; lead?: ReactNode; children?: ReactNode; picture?: ReactNode; id?: string }) {
  return (
    <>
      <header className="pg-head na-lake" id={id} data-picture={picture ? "" : undefined}>
        <div className="pg-head__in">
          <h1 className="pg-title">{title}</h1>
          {lead && <p className="pg-lead">{lead}</p>}
          {children && <div className="pg-actions">{children}</div>}
        </div>
      </header>
      {picture && <div className="pg-picture">{picture}</div>}
    </>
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
