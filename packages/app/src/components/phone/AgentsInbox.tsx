// Phones: the Agents tab, the app's home. Every agent across all projects, sorted by what it needs
// from you (AgentList), "+" for a new one, and Autopilot where the computer has it.
import { Button, EmptyState, NavigationBarButton, PlusIcon, SettingRow, SettingsGroup } from "fluid-goo";
import { useMemo, useState } from "react";
import { attentionCount } from "../../lib/autopilot";
import { buildInbox, type Inbox } from "../../lib/inbox";
import { ALL_PAGES } from "../../lib/nav";
import { phoneRouter, usePhoneNav } from "../../lib/phoneRoute";
import { useCatalogSheet, useDaemon } from "../../lib/store";
import { useAutopilotSupported } from "../autopilot/hooks";
import { AgentList } from "./AgentList";
import { useOffline } from "./ConnectionBanner";
import { NewSheet } from "./NewSheet";
import { PhonePageFrame } from "./PhonePageFrame";
import { useHasState, Waiting } from "./Waiting";

/** The inbox for the badge and the screens (all projects, or one). */
export function useInbox(project?: string): Inbox {
  const sessions = useDaemon((c) => c.state?.sessions);
  const profiles = useDaemon((c) => c.state?.profiles);
  return useMemo(() => buildInbox(sessions, profiles, { project }), [sessions, profiles, project]);
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** "7 agents · 2 need you". */
export function inboxLine(i: Inbox): string | undefined {
  if (!i.counts.all) return undefined;
  return [plural(i.counts.all, "agent"), i.counts.needs ? `${i.counts.needs} need${i.counts.needs === 1 ? "s" : ""} you` : i.counts.working ? `${i.counts.working} working` : ""].filter(Boolean).join(" · ");
}

const AUTOPILOT = ALL_PAGES.find((p) => p.optional === "autopilot")!;

export function AgentsInbox() {
  const inbox = useInbox();
  const loaded = useHasState();
  const retap = usePhoneNav((s) => (s.tab === "agents" ? s.retap : 0));
  const openCatalog = useCatalogSheet((c) => c.setOpen);
  const [adding, setAdding] = useState(false);
  const autopilot = useAutopilotSupported();
  const attention = useDaemon((c) => attentionCount(c.state?.autopilot));
  const offline = useOffline();
  return (
    <>
      <PhonePageFrame
        title="Agents"
        eyebrow={loaded ? inboxLine(inbox) : undefined}
        scrollTopKey={retap}
        actions={<NavigationBarButton data-tour="new-agent" icon={<PlusIcon />} aria-label="New agent" onClick={() => setAdding(true)} />}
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
              actions={
                // Out of reach, nothing here could start (the notice over the tabs says why).
                !offline && (
                  <>
                    <Button variant="primary" leadingIcon={<PlusIcon />} onClick={() => setAdding(true)}>
                      New agent
                    </Button>
                    <Button variant="plain" onClick={() => openCatalog(true)}>
                      Install agents
                    </Button>
                  </>
                )
              }
            />
          </div>
        ) : (
          <AgentList inbox={inbox} label="Agents" />
        )}
        {loaded && autopilot && (
          <SettingsGroup>
            <SettingRow
              icon={<AUTOPILOT.Icon />}
              iconColor="gray"
              label="Autopilot"
              description="A project agent with its own inbox"
              detail={attention > 0 ? String(attention) : undefined}
              onClick={() => phoneRouter().push({ k: "autopilot" })}
            />
          </SettingsGroup>
        )}
      </PhonePageFrame>
      <NewSheet open={adding} onClose={() => setAdding(false)} />
    </>
  );
}
