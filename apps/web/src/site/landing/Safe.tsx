// What stays on the computer. Said once, plainly; the proof is its own page.
import { ButtonLink } from "fluid-goo";

export function Safe() {
  return (
    <section className="lp-block sf" aria-labelledby="safe-title">
      <h2 id="safe-title" className="lp-h2">
        Your code stays on your computer.
      </h2>
      <div className="sf__text">
        <p className="lp-lead">Agents, terminals and files live in a service on your own machine. They keep running when you close the window. There is no cloud copy, and the desktop app needs no account.</p>
        <p className="lp-lead">From your phone, everything travels sealed: the relay in between passes messages it cannot read.</p>
        <ButtonLink variant="soft" href="/security/">
          How the sealing works
        </ButtonLink>
      </div>
    </section>
  );
}
