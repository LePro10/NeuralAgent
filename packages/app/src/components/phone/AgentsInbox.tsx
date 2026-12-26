// Phones: the Agents tab, the app's home. Every agent across all projects, sorted by what it needs
// from you (agents/AgentList.tsx), then a one-tap start in a recent project; "+" for any other.
import { Button, EmptyState, NavigationBarButton, PlusIcon } from "fluid-goo";
import { useMemo } from "react";
import { buildInbox, type Inbox } from "../../lib/inbox";
import { usePhoneNav } from "../../lib/phoneRoute";
import { useOpenAgent } from "../../lib/openAgent";
import { useDaemon } from "../../lib/store";
import { AgentList } from "../agents/AgentList";
import { boardOf } from "../agents/board";
import { StartRows } from "../agents/StartRows";
import { useOffline } from "./ConnectionBanner";
import { NewAgentMenu } from "./NewAgentMenu";
import { PhonePageFrame } from "./PhonePageFrame";
import { useHasState, Waiting } from "./Waiting";

/** The inbox for the badge and the screens (all projects, or one). */
export function useInbox(project?: string): Inbox {
  const sessions = useDaemon((c) => c.state?.sessions);
  const profiles = useDaemon((c) => c.state?.profiles);
  return useMemo(() => buildInbox(sessions, profiles, { project }), [sessions, profiles, project]);
}

export function AgentsInbox() {
  const inbox = useInbox();
  const board = useMemo(() => boardOf(inbox), [inbox]);
  const loaded = useHasState();
  const retap = usePhoneNav((s) => (s.tab === "agents" ? s.retap : 0));
  const openAgent = useOpenAgent();
  const offline = useOffline();
  return (
    <PhonePageFrame
      title="Agents"
      scrollTopKey={retap}
      actions={<NewAgentMenu trigger={<NavigationBarButton data-tour="new-agent" icon={<PlusIcon />} aria-label="New agent" disabled={offline} />} />}
    >
      {!loaded ? (
        <Waiting />
      ) : inbox.counts.all === 0 ? (
        <div className="na-phone__center">
          <EmptyState
            illustration="agents"
            title="No agents yet"
            description={
              offline
                ? "You can start one once your computer answers again."
                : "Start one in a project. It keeps working on your computer when you put the phone away."
            }
            // Out of reach, nothing here could start (the notice over the tabs says why).
            actions={
              !offline && (
                <NewAgentMenu
                  trigger={
                    <Button variant="primary" leadingIcon={<PlusIcon />}>
                      New agent
                    </Button>
                  }
                />
              )
            }
          />
        </div>
      ) : (
        <div className="na-phone__bleed">
          <AgentList
            touch
            label="Agents"
            onOpen={openAgent}
            sections={[
              { id: "needs", label: "Needs you", items: board.needs },
              { id: "failed", label: "Failed", items: board.failed },
              { id: "working", label: "Working", items: inbox.working },
              // What was not looked at first, so folding never hides it.
              { id: "finished", label: "Finished", items: [...board.finished, ...board.others], folds: true },
            ]}
          />
          {!offline && <StartRows onStarted={(s) => openAgent(s.id)} />}
        </div>
      )}
    </PhonePageFrame>
  );
}
