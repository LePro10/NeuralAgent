// Which agents run in it: the names, set large. The four with a mark in the app carry it here (AgentLogo, nominative use);
// the others are plain names, never a made-up icon.
import { AgentLogo, agentLogoId } from "../../../../../packages/app/src/components/AgentLogo";
import { AGENTS } from "../content";

export function Agents() {
  const marked = AGENTS.filter((a) => agentLogoId({ engine: a.id }));
  const plain = AGENTS.filter((a) => !agentLogoId({ engine: a.id }));
  return (
    <section className="lp-block ag" aria-labelledby="agents-title">
      <h2 id="agents-title" className="lp-h2">
        Bring the agents you already use.
      </h2>
      <ul className="ag__names">
        {[...marked, ...plain].map((a) => (
          <li key={a.id}>
            {agentLogoId({ engine: a.id }) && (
              <span className="ag__mark" aria-hidden>
                <AgentLogo engine={a.id} size={40} />
              </span>
            )}
            {a.name}
          </li>
        ))}
      </ul>
      <p className="lp-lead">Each one signs in with your own subscription or key. A missing one installs in one click. Any other terminal program runs in a pane too.</p>
    </section>
  );
}
