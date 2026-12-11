// The first screen: the promise, one action for the visitor's own system, one quiet second, one line of small print.
// Then the app arrives: ScrollZoom (the one motion of this section) from huge and cropped into its window.
import { ButtonLink, ProductShot, ScrollZoom } from "fluid-goo";
import { useRelease } from "../ui/release";
import { demoHref } from "../stage/world";
import { useNarrow } from "./lib";
import "./hero.css";

export function Hero() {
  const { cta, latest, phone } = useRelease();
  const narrow = useNarrow();
  return (
    <>
      <header className="lp-hero">
        <h1 className="lp-hero__title">
          Many agents.
          <br />
          One calm place.
        </h1>
        <p className="lp-lead lp-hero__lead">
          NeuralAgent runs your coding agents side by side on your own computer, keeps them going, and speaks up only when one needs you.
        </p>
        <div className="lp-hero__actions">
          <ButtonLink size="lg" href={cta.href}>
            {cta.label}
          </ButtonLink>
          <ButtonLink size="lg" variant="glass" href={demoHref("grid")}>
            Try it live
          </ButtonLink>
        </div>
        <p className="lp-fine">
          {latest ? `Version ${latest.version} · ` : ""}Free and open source{phone ? "" : " · macOS, Windows and Linux"}
        </p>
      </header>

      <section className="lp-zoom" aria-label="The app">
        <ScrollZoom align="start" caption="Four agents in one project, side by side, each in its own terminal.">
          {narrow ? (
            <ProductShot device="phone" label="NeuralAgent on a phone">
              <img className="lp-shot__img" src="/demo/phone-hero.webp" width={390} height={844} alt="The NeuralAgent phone app with a Claude Code agent at work." decoding="async" fetchPriority="low" />
            </ProductShot>
          ) : (
            <ProductShot className="lp-shot" label="NeuralAgent on the desktop">
              <img className="lp-shot__img" src="/demo/desk-hero.webp" width={2304} height={1440} alt="The NeuralAgent desktop app: four coding agents working side by side in a grid of terminal panes." decoding="async" fetchPriority="low" />
            </ProductShot>
          )}
        </ScrollZoom>
      </section>
    </>
  );
}
