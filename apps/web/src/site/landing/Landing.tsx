// The landing page, one calm story: hero → the app arrives → a few facts → calm until it is about you → the real app →
// your phone, sealed → download → questions → the close. Each section answers the scroll with one thing that belongs to it.
import { ButtonLink, CheckmarkCircleFillIcon } from "fluid-goo";
import { SiteFrame } from "../frame/SiteFrame";
import { demoHref } from "../stage/world";
import { useRelease } from "../ui/release";
import { Calm } from "./Calm";
import { Facts } from "./Facts";
import { Get } from "./Get";
import { Hero } from "./Hero";
import { Live } from "./Live";
import { Questions } from "./Questions";
import { Remote } from "./Remote";
import "./landing.css";
import "./close.css";

/** The product's last word: the toolbar capsule with nothing to answer. */
function LastWord() {
  return (
    <div className="lp-last" role="img" aria-label="Nothing needs you">
      <CheckmarkCircleFillIcon aria-hidden />
      <span>Nothing needs you</span>
    </div>
  );
}

export function Landing() {
  const { cta } = useRelease();
  return (
    <SiteFrame
      current="/"
      cta={{
        title: "Let them work.",
        lead: "Free and open source. Start your agents, close the window, and come back when one needs you.",
        actions: (
          <>
            <ButtonLink size="lg" href={cta.href}>
              {cta.label}
            </ButtonLink>
            <ButtonLink size="lg" variant="glass" href={demoHref("grid")}>
              Try it live
            </ButtonLink>
          </>
        ),
        media: <LastWord />,
      }}
    >
      <main id="main">
        <Hero />
        <Facts />
        <Calm />
        <Live />
        <Remote />
        <Get />
        <Questions />
      </main>
    </SiteFrame>
  );
}
