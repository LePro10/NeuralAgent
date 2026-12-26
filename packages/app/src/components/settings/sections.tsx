// The sections of Settings: which exist on this device, what each shows in the list (symbol, a
// one-word summary) and what it renders. Titles, groups and search words come from
// `searchIndex.ts` (pure, tested); the phone root, the desktop dialog and the search all read
// this one list.
import {
  BellIcon,
  BubbleLeftIcon,
  FolderIcon,
  HandRaisedIcon,
  InfoCircleIcon,
  IphoneIcon,
  LaptopIcon,
  MicIcon,
  PaintbrushIcon,
  PersonIcon,
  PuzzlepieceExtensionIcon,
  SparklesIcon,
  TerminalIcon,
  WaveformIcon,
  type SystemColor,
} from "fluid-goo";
import type { ReactNode } from "react";
import { useAlerts } from "../../lib/alerts";
import { presenceLabel } from "../../lib/discord";
import type { SectionId } from "../../lib/settingsRoute";
import { useDaemon, usePlatform } from "../../lib/store";
import { useTheme } from "../../lib/theme";
import { useUpdates } from "../../lib/updates";
import { AboutPanel } from "./AboutPanel";
import { AgentsPanel } from "./AgentsPanel";
import { AppearancePanel, backgroundDetail, modeLabel } from "./AppearancePanel";
import { CallsPanel } from "./CallsPanel";
import { DictationHistory } from "./DictationHistory";
import { DiscordPanel } from "./DiscordPanel";
import { McpPanel, mcpDetail } from "./McpPanel";
import { NeuralPanel, PROVIDERS } from "./NeuralPanel";
import { NotificationsPanel, alertsSummary } from "./NotificationsPanel";
import { PrivacyPanel, ReportForm } from "./PrivacyPanel";
import { ProfilesPanel, profileDetail } from "./ProfilesPanel";
import { RemotePanel } from "./RemotePanel";
import { ServiceDetail, SystemPanel } from "./SystemPanel";
import { VoicePanel } from "./VoicePanel";
import { WorkspaceDetail, WorkspacesPanel } from "./WorkspacesPanel";
import { useLayoutMode } from "@neuralagent/ui";
import { isArchived } from "../../lib/archive";
import { GROUPS, SECTIONS, type GroupId } from "./searchIndex";

export interface Detail {
  title: string;
  node: ReactNode;
}

export interface SectionDef {
  id: SectionId;
  group: GroupId;
  title: string;
  icon: ReactNode;
  color: SystemColor | "accent";
  keywords: string[];
  /** A word or two at the end of the row in the list ("Dark", "3 on"). */
  summary?: ReactNode;
  /** Something is here: a sign-in waits for the person (orange), an update can be installed (blue). */
  attention?: "needs" | "update" | false;
  /** A full page of its own (a remote's account page), not content inside a settings page. */
  own?: boolean;
  render: () => ReactNode;
  /** A detail page by its key, for links and reloads (phones keep the key in the URL). */
  detail?: (key: string, back: () => void) => Detail | undefined;
}

export interface SectionGroup {
  id: GroupId;
  title: string;
  items: SectionDef[];
}

const LOOK: Record<SectionId, { icon: ReactNode; color: SystemColor | "accent" }> = {
  appearance: { icon: <PaintbrushIcon />, color: "blue" },
  notifications: { icon: <BellIcon />, color: "red" },
  agents: { icon: <TerminalIcon />, color: "gray" },
  profiles: { icon: <PersonIcon />, color: "teal" },
  mcp: { icon: <PuzzlepieceExtensionIcon />, color: "green" },
  workspaces: { icon: <FolderIcon />, color: "cyan" },
  neural: { icon: <SparklesIcon />, color: "accent" },
  voice: { icon: <MicIcon />, color: "pink" },
  calls: { icon: <WaveformIcon />, color: "green" },
  remote: { icon: <IphoneIcon />, color: "blue" },
  system: { icon: <LaptopIcon />, color: "gray" },
  discord: { icon: <BubbleLeftIcon />, color: "brown" },
  about: { icon: <InfoCircleIcon />, color: "gray" },
  privacy: { icon: <HandRaisedIcon />, color: "blue" },
};

/** Every section of this device, grouped. On a phone or in a browser the computer's group carries its name. */
export function useSections(): SectionGroup[] {
  const platform = usePlatform();
  const phone = useLayoutMode() === "phone";
  const remote = platform.kind !== "desktop";
  const hostName = useDaemon((c) => c.host?.name ?? null);
  const settings = useDaemon((c) => c.state?.settings);
  const paired = useDaemon((c) => c.state?.remote.devices?.length ?? 0);
  const remoteStatus = useDaemon((c) => c.state?.remote.status);
  const mcp = useDaemon((c) => c.state?.mcp);
  const wsList = useDaemon((c) => c.state?.workspaces);
  const installed = useDaemon((c) => c.state?.catalog.filter((a) => a.installed).length ?? 0);
  const profiles = useDaemon((c) => c.state?.profiles);
  const custom = (profiles ?? []).filter((p) => !p.builtin);
  const u = useUpdates();
  const appearance = useTheme((t) => t.appearance);
  useAlerts((a) => a.mode);
  const host = remote ? hostName : null;
  const servers = (mcp ?? []).filter((s) => s.enabled).length;
  const pending = remoteStatus === "pending";

  const content: Record<SectionId, Omit<SectionDef, "id" | "group" | "title" | "icon" | "color" | "keywords"> & { title?: string }> = {
    appearance: { summary: modeLabel(appearance), render: () => <AppearancePanel />, detail: (key) => (key === "background" ? backgroundDetail() : undefined) },
    notifications: { summary: alertsSummary(), render: () => <NotificationsPanel /> },
    agents: { summary: installed ? `${installed} installed` : undefined, render: () => <AgentsPanel /> },
    profiles: {
      summary: custom.length ? String(custom.length) : undefined,
      render: () => <ProfilesPanel />,
      detail: (key, back) => {
        if (key === "new") return profileDetail(null, back);
        const p = custom.find((x) => `p-${x.id}` === key);
        return p ? profileDetail(p, back) : undefined;
      },
    },
    mcp: { summary: servers ? `${servers} on` : undefined, render: () => <McpPanel />, detail: (key, back) => mcpDetail(mcp, key, back) },
    workspaces: {
      title: phone ? "Projects" : undefined,
      summary: wsList?.length ? String(wsList.length) : undefined,
      render: () => <WorkspacesPanel />,
      detail: (key) => {
        const w = wsList?.find((x) => `ws-${x.id}` === key);
        return w ? { title: w.name, node: <WorkspaceDetail id={w.id} /> } : undefined;
      },
    },
    neural: { summary: PROVIDERS.find((p) => p.value === settings?.llm.provider)?.label, render: () => <NeuralPanel hostName={host} /> },
    voice: {
      render: () => <VoicePanel mac={!!platform.trafficLights} hostName={host} />,
      detail: (key) => (key === "history" ? { title: "Recent dictations", node: <DictationHistory /> } : undefined),
    },
    calls: { render: () => <CallsPanel hostName={host} /> },
    remote: remote
      ? platform.account
        ? { title: "Remote access", own: true, render: () => platform.account!.render() }
        : { title: "Remote access", render: () => <RemotePanel /> }
      : { summary: pending ? "Waiting" : paired ? `${paired} paired` : undefined, attention: pending && "needs", render: () => <RemotePanel /> },
    system: {
      render: () => <SystemPanel hostName={host ?? undefined} />,
      detail: (key) => (key === "service" ? { title: "Background service", node: <ServiceDetail hostName={host ?? undefined} /> } : undefined),
    },
    discord: { summary: presenceLabel(settings?.discord_presence), render: () => <DiscordPanel hostName={host} /> },
    about: {
      summary: u.offer ? (u.kind === "web" ? "New version" : `${u.offer.version} available`) : u.current || undefined,
      attention: !!u.offer && "update",
      render: () => <AboutPanel hostName={host} />,
    },
    privacy: {
      render: () => <PrivacyPanel />,
      detail: (key) => (key === "report" ? { title: "Report a problem", node: <ReportForm /> } : undefined),
    },
  };

  // Neural is shelved (D98): its own settings and those of calls to it are not shown. Voice
  // (dictation) stays, so its group is just "Voice".
  const shelved = isArchived("neural");
  const hidden = (id: SectionId) => shelved && (id === "neural" || id === "calls");
  return GROUPS.map((g) => ({
    id: g.id,
    // On a phone "this computer" is somewhere else: call it by its name.
    title: g.id === "computer" && remote ? (hostName ?? "Your computer") : g.title,
    items: SECTIONS.filter((s) => s.group === g.id && !hidden(s.id)).map((s) => ({ ...s, ...LOOK[s.id], ...content[s.id], title: content[s.id].title ?? s.title })),
  }));
}
