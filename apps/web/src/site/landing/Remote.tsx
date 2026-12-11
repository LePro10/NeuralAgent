// The phone remote and why it is private. The page turns to ink (ScrollTone); inside, the push is taken apart by the scroll
// (ScrollLayers): what you see, the sealed envelope, what the relay sees. Facts: site/content/security.ts, D28.
import { ButtonLink, LockFillIcon, ScrollLayers, ScrollTone } from "fluid-goo";
import { CIPHER_HEX, PLAIN, group4 } from "../content/security";
import { Glyph } from "./lib";
import "./remote.css";

function Question() {
  return (
    <div className="rm-layer rm-layer--base">
      <div className="rm-ask">
        <span className="rm-ask__app"><Glyph engine="claude" size={20} /></span>
        <span className="rm-ask__who">
          <b>Claude Code</b>
          <span>billing-api</span>
        </span>
        <span className="rm-ask__tag">Needs you</span>
      </div>
      <p className="rm-ask__q">{PLAIN}</p>
      <div className="rm-ask__btns" aria-hidden>
        <span>Deny</span>
        <span className="rm-ask__go">Allow</span>
      </div>
    </div>
  );
}

function Sealed() {
  return (
    <div className="rm-layer rm-layer--sealed" aria-hidden>
      <div className="rm-seal">
        <p className="rm-seal__label"><LockFillIcon aria-hidden /> Sealed with AES-256-GCM</p>
        <p className="rm-seal__hex">{group4(CIPHER_HEX)}</p>
      </div>
    </div>
  );
}

function Relay() {
  return (
    <div className="rm-layer rm-layer--relay" aria-hidden>
      <div className="rm-relay">
        <p className="rm-relay__label">What the relay sees</p>
        <p className="rm-relay__line">An envelope for your phone. 31 bytes. No words.</p>
      </div>
    </div>
  );
}

export function Remote() {
  return (
    <ScrollTone tone="ink" scheme="dark" className="rm-ink">
      <section id="phone" className="rm" aria-labelledby="remote-title">
        <div className="rm__head">
          <h2 id="remote-title" className="lp-h2">
            Only you can read it.
          </h2>
          <p className="lp-lead">
            Allow or deny from your phone. The question is sealed on your computer and opened on your phone; the relay between them carries an envelope it cannot read.
          </p>
          <p className="lp-lead">On iPhone, add the web app to your Home Screen. On Android there is an app. Both get a push when an agent needs you.</p>
          <div className="rm__links">
            <ButtonLink variant="glass" href="/security/">
              How it is sealed
            </ButtonLink>
          </div>
        </div>
        <ScrollLayers
          className="rm-layers"
          label="A push, layer by layer"
          layers={[
            { label: "What you see: the question, on your phone.", content: <Question /> },
            { label: "What travels: the same question, sealed. Only your two devices hold the key.", content: <Sealed /> },
            { label: "What the relay sees: an address, never the message.", content: <Relay /> },
          ]}
        />
      </section>
    </ScrollTone>
  );
}
