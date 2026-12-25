// The first words. The app itself stands right under them (story/Story.tsx).
import { ButtonLink } from "fluid-goo";
import { SendToComputer } from "../pages/download/SendToComputer";
import { demoHref } from "../story/world";
import { useRelease } from "../ui/release";

export function Hero() {
  const { cta, phone } = useRelease();
  return (
    <header className="lp-hero">
      <h1>Run your coding agents side by side.</h1>
      <p>Step in only when one asks. Free and open source, on your own computer.</p>
      <div className="lp-hero__do">
        {phone ? (
          <SendToComputer size="lg" variant="primary" />
        ) : (
          <ButtonLink size="lg" href={cta.href}>
            {cta.label}
          </ButtonLink>
        )}
        <ButtonLink size="lg" variant="glass" href={demoHref("work", phone ? "phone" : "desk")}>
          {phone ? "Try it" : "Try it here"}
        </ButtonLink>
      </div>
    </header>
  );
}
