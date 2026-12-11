// /security/: the sealed-in-transit walkthrough with every exact fact, the honest limits, what leaves your computer.
// Clarity first: one question travels in four steps; the only motion is the prompt turning into its sealed form in step two.
import "./security.css";
import { Fragment } from "react";
import { CodeBlock } from "fluid-goo";
import { SiteFrame } from "../../frame/SiteFrame";
import { CIPHER_HEX, FACTS, LEAVES, LIMITS, NONCE_HEX, PLAIN, SEAL_STEPS, group4 } from "../../content/security";
import { useClose } from "../shared/close";
import { Column, PageHead } from "../shared/PageHead";

const REPRODUCE = `// Browser console or Node 20+. Reproduces the envelope below.
const key = await crypto.subtle.importKey(
  "raw",
  await crypto.subtle.digest("SHA-256", new TextEncoder().encode("NeuralAgent site demo key")),
  "AES-GCM", false, ["encrypt"],
);
const iv = new Uint8Array(12); iv[11] = 1; // 96-bit counter nonce, counter 1
const sealed = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode("${PLAIN}"));
console.log([...new Uint8Array(sealed)].map((b) => b.toString(16).padStart(2, "0")).join(""));`;

/** The figure of each step: what is on the wire at that point. */
function Figure({ i }: { i: number }) {
  if (i === 0)
    return (
      <figure className="sc-fig" aria-label="The prompt on your computer">
        <p className="sc-cap">On your computer</p>
        <p className="sc-plain">{PLAIN}</p>
        <p className="sc-meta">Claude Code · npm test</p>
      </figure>
    );
  if (i === 1)
    return (
      <figure className="sc-fig sc-fig--seal" aria-label="The prompt, sealed">
        <p className="sc-cap">Leaves your computer as</p>
        <div className="sc-swap">
          <p className="sc-plain sc-swap__plain" aria-hidden>{PLAIN}</p>
          <p className="sc-hex sc-swap__hex">{group4(CIPHER_HEX)}</p>
        </div>
        <p className="sc-meta">
          AES-256-GCM · 15 bytes become 31 (the message and a 16-byte tag) · nonce <span className="sc-mono">{group4(NONCE_HEX)}</span>
        </p>
        <p className="sc-sr">{PLAIN} becomes the sealed bytes {CIPHER_HEX}.</p>
      </figure>
    );
  if (i === 2)
    return (
      <figure className="sc-fig" aria-label="What the relay sees">
        <p className="sc-cap">What the relay sees</p>
        <dl className="sc-env">
          <div><dt>To</dt><dd>your phone, a device of your account</dd></div>
          <div><dt>From</dt><dd>your computer</dd></div>
          <div><dt>Message</dt><dd className="sc-hex sc-hex--dim">{group4(CIPHER_HEX).slice(0, 29)}…</dd></div>
        </dl>
        <p className="sc-meta">An address and bytes it cannot open.</p>
      </figure>
    );
  return (
    <figure className="sc-fig" aria-label="The prompt on your phone">
      <p className="sc-cap">On your phone</p>
      <p className="sc-plain">{PLAIN}</p>
      <div className="sc-btns" aria-hidden>
        <span>Deny</span>
        <span className="sc-allow">Allow</span>
      </div>
    </figure>
  );
}

function Journey() {
  return (
    <Column id="journey" className="sc-journey" aria-labelledby="sc-journey-h">
      <h2 id="sc-journey-h" className="pg-h2">One question, four steps.</h2>
      <ol className="sc-steps">
        {SEAL_STEPS.map((s, i) => (
          <li key={s.title} className="sc-step">
            <div className="sc-step__text">
              <h3>{s.title}</h3>
              <p>{s.text}</p>
            </div>
            <Figure i={i} />
          </li>
        ))}
      </ol>
      <details className="sc-repro">
        <summary>Check the sealed message yourself</summary>
        <p className="pg-note">
          The envelope in step two is real: the key is the SHA-256 of a fixed phrase, so anyone can reproduce it. Your own messages use keys
          from the handshake, which only your two devices hold.
        </p>
        <CodeBlock code={REPRODUCE} language="js" wrap />
      </details>
    </Column>
  );
}

function Facts() {
  return (
    <Column id="facts" className="sc-block" aria-labelledby="sc-facts-h">
      <h2 id="sc-facts-h" className="pg-h2">The exact facts.</h2>
      <dl className="sc-facts">
        {FACTS.map((f) => (
          <div key={f.key} className="sc-fact">
            <dt>{f.key}</dt>
            <dd>
              {f.value}
              {f.href && (
                <>
                  {" "}
                  <a href={f.href} target="_blank" rel="noopener noreferrer">Open the Security tab</a>
                </>
              )}
            </dd>
          </div>
        ))}
      </dl>
    </Column>
  );
}

function Limits() {
  return (
    <Column id="limits" className="sc-block" aria-labelledby="sc-limits-h">
      <h2 id="sc-limits-h" className="pg-h2">What it does not do.</h2>
      <div className="sc-limits">
        {LIMITS.map((l) => (
          <div key={l.title}>
            <h3>{l.title}</h3>
            <p>{l.text}</p>
          </div>
        ))}
      </div>
    </Column>
  );
}

function Leaves() {
  return (
    <Column id="leaves" className="sc-block" aria-labelledby="sc-leaves-h">
      <h2 id="sc-leaves-h" className="pg-h2">What leaves your computer.</h2>
      <p className="pg-lead sc-llead">
        Everything that does, and where it goes. <a href="/privacy/">The privacy policy</a> has the full list.
      </p>
      <dl className="sc-facts">
        {LEAVES.map((l) => (
          <Fragment key={l.what}>
            <div className="sc-fact">
              <dt>{l.what}</dt>
              <dd>{l.where}</dd>
            </div>
          </Fragment>
        ))}
      </dl>
    </Column>
  );
}

export function Security() {
  return (
    <SiteFrame current="/security/" cta={useClose("Only your devices can read it.")}>
      <main id="main" className="sc">
        <PageHead
          title="Sealed in transit."
          lead="What your agents ask travels from your computer to your phone as a sealed message. The relay in between can read the address on the envelope, never the message."
        />
        <Journey />
        <Facts />
        <Limits />
        <Leaves />
      </main>
    </SiteFrame>
  );
}
