// The first screen: the promise, one action for the visitor's own system, one quiet second, one line of small print.
// Then the app arrives: ScrollZoom (the one motion of this section) from huge and cropped into its window.
import { ButtonLink, ProductShot, ScrollZoom } from "fluid-goo";
import { useRelease } from "../ui/release";
import { demoHref, posterSrc } from "../stage/world";
import { useNarrow, useScheme } from "./lib";
import "./hero.css";

export function Hero() {
  const { cta, latest, phone } = useRelease();
  const narrow = useNarrow();
  const scheme = useScheme();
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
        <ScrollZoom align="start" caption="One project, several agents. The one that needs you says so.">
          {narrow ? (
            <ProductShot device="phone" label="NeuralAgent on a phone">
              <img className="lp-shot__img" src={posterSrc("phone", "hero", scheme)} width={390} height={844} alt="The NeuralAgent phone app: one agent needs you, two are working, the rest are finished." decoding="async" fetchPriority="low" />
            </ProductShot>
          ) : (
            <ProductShot className="lp-shot" label="NeuralAgent on the desktop">
              <img className="lp-shot__img" src={posterSrc("desk", "hero", scheme)} width={2304} height={1440} alt="The NeuralAgent desktop app: Claude Code as a chat asking to run a command, beside two other agents at work." decoding="async" fetchPriority="low" />
            </ProductShot>
          )}
        </ScrollZoom>
      </section>
    </>
  );
}
