// /security/: the sealed-in-transit walkthrough with every exact fact, the honest limits, what leaves your computer.
// Clarity first: one question travels in four steps; the first and the last are the app itself, the two between are what is on the wire.
import { Fragment } from "react";
import { SiteFrame } from "../../frame/SiteFrame";
import { Phone, Picture } from "../../frame/Device";
import { CIPHER_HEX, FACTS, LEAVES, LIMITS, NONCE_HEX, PLAIN, SEAL_STEPS, group4 } from "../../content/security";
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

/** What there is to see at each step: the app's own question, the bytes it becomes, what the relay can read, the phone. */
function Figure({ i }: { i: number }) {
  if (i === 0) return <div className="sc-card"><Picture name="ask-card" w={355} h={244} alt="The question in the window: Claude wants to run a command, npm test. Deny or Allow." /></div>;
  if (i === 1)
    return (
      <div className="sc-wire">
        <p className="sc-hex">{group4(CIPHER_HEX)}</p>
        <p className="sc-meta">
          That is &ldquo;{PLAIN}&rdquo;, sealed: 15 bytes become 31, the message and a 16-byte tag. Nonce <span className="sc-mono">{group4(NONCE_HEX)}</span>.
        </p>
      </div>
    );
  if (i === 2)
    return (
      <div className="sc-wire">
        <dl className="sc-env">
          <div><dt>To</dt><dd>your phone, a device of your account</dd></div>
          <div><dt>From</dt><dd>your computer</dd></div>
          <div><dt>Message</dt><dd className="sc-mono">{group4(CIPHER_HEX).slice(0, 29)}…</dd></div>
        </dl>
      </div>
    );
  return <Phone className="sc-phone"><Picture name="chat-ask" w={360} h={780} alt="The same question on the phone, with Deny and Allow." /></Phone>;
}

function Journey() {
  return (
    <Column id="journey" className="sc-journey" aria-labelledby="sc-journey-h">
      <h2 id="sc-journey-h" className="pg-h2">One question, four steps</h2>
      <ol className="sc-steps">
        {SEAL_STEPS.map((s, i) => (
          <li key={s.title} className="sc-step">
            <div className="sc-step__text">
              <h3>{s.title}</h3>
              <p>{s.text}</p>
            </div>
            <div className="sc-fig"><Figure i={i} /></div>
          </li>
        ))}
      </ol>
      <details className="sc-repro">
        <summary>Check the sealed message yourself</summary>
        <p className="pg-note">
          The envelope in step two is real: the key is the SHA-256 of a fixed phrase, so anyone can reproduce it. Your own messages use keys
          from the handshake, which only your two devices hold.
        </p>
        <pre className="block"><code>{REPRODUCE}</code></pre>
      </details>
    </Column>
  );
}

function Facts() {
  return (
    <Column id="facts" className="sc-block" aria-labelledby="sc-facts-h">
      <h2 id="sc-facts-h" className="pg-h2">The exact facts</h2>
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
      <h2 id="sc-limits-h" className="pg-h2">What it does not do</h2>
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
      <h2 id="sc-leaves-h" className="pg-h2">What leaves your computer</h2>
      <p className="lead sc-llead">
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
    <SiteFrame current="/security/">
      <div className="sc">
        <PageHead
          title="Sealed on the way."
          lead="Your agents run on your computer, and your code stays there. What they ask travels to your phone as a sealed message: the relay in between reads the address, never the letter."
        />
        <Journey />
        <Facts />
        <Limits />
        <Leaves />
      </div>
    </SiteFrame>
  );
}
