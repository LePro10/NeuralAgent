// The landing page: the first words over a lake, the app on stage for one job (story/), then what one needs to get it.
import { SiteFrame } from "../frame/SiteFrame";
import { Story } from "../story/Story";
import { Agents } from "./Agents";
import { Get } from "./Get";
import { Hero } from "./Hero";
import { Questions } from "./Questions";
import { Safe } from "./Safe";
import "./landing.css";

export function Landing() {
  return (
    <SiteFrame current="/" className="lp-page">
      <main id="main">
        <Story hero={<Hero />} />
        <Get />
        <Agents />
        <Safe />
        <Questions />
      </main>
    </SiteFrame>
  );
}
