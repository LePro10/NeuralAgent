// Settings → About and updates: which version runs, whether a newer one is out, what is new, and
// the way back into the tour. Desktop: app and background-service versions (the service follows
// once no agent runs). Web remote and Android: this page's version, and the computer's update
// from afar. State and checks: lib/updates.ts (the same as the sidebar's Update button).
import { toast } from "@neuralagent/ui";
import {
  ArrowUpCircleIcon,
  Badge,
  Banner,
  Button,
  DocTextIcon,
  MapIcon,
  Progress,
  SettingRow,
  SettingsGroup,
  SparklesIcon,
} from "fluid-goo";
import { useEffect } from "react";
import { checkHostUpdate, installHostUpdate, useHostUpdate, watchHostUpdate } from "../../lib/host";
import { requestTour } from "../../lib/settingsRoute";
import { useClient, usePlatform } from "../../lib/store";
import { applyUpdate, checkNow, openUpdateDialog, useUpdates } from "../../lib/updates";
import { BrandMark } from "../BrandMark";
import { CHANGELOG_URL } from "../ReleaseNotes";
import { useSwitchService } from "../SwitchDialog";
import { Controls, Stack, Value } from "./kit";

const SITE = "https://agent.neuralhub.dev";
/** The release notes, in front: on the desktop their dialog stacks above Settings (NotesSheet). */
const showNotes = (mode: "offer" | "current") => openUpdateDialog(mode);
const time = (ms: number) => new Date(ms).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });

export function AboutPanel({ hostName }: { hostName: string | null }) {
  const platform = usePlatform();
  const u = useUpdates();
  const web = u.kind === "web";
  const remote = !platform.updates && !!hostName;
  return (
    <Stack>
      <header className="na-set-about">
        <span className="na-set-about__mark">
          <BrandMark size={34} />
        </span>
        <div className="na-set-about__name">NeuralAgent</div>
        {u.current && <div className="na-set-about__version">Version {u.current}</div>}
      </header>
      {u.offer && !u.installing && (
        <Banner
          tone="info"
          icon={<ArrowUpCircleIcon />}
          title={web ? "A newer version of this page is ready" : `Version ${u.offer.version} is available`}
          actions={
            <>
              <Button size="sm" variant="soft" onClick={() => showNotes("offer")}>
                What's new
              </Button>
              <Button size="sm" onClick={() => void applyUpdate()}>
                {web ? "Reload" : "Install"}
              </Button>
            </>
          }
        >
          {web ? "Reloading loads it; agents keep running." : "Agents keep running while the app updates."}
        </Banner>
      )}
      {(platform.updates || web) && <ThisDevice web={web} />}
      {remote && <HostUpdates hostName={hostName} />}
      <SettingsGroup>
        <SettingRow
          data-setting="notes"
          icon={<SparklesIcon />}
          iconColor="accent"
          label={`What's new in ${u.current || "this version"}`}
          keywords={["changelog", "release notes"]}
          onClick={() => showNotes("current")}
        />
        <SettingRow icon={<DocTextIcon />} iconColor="gray" label="Full changelog" description="agent.neuralhub.dev/changelog" onClick={() => platform.openExternal(CHANGELOG_URL)} />
        <SettingRow
          data-setting="tour"
          icon={<MapIcon />}
          iconColor="green"
          label="Take the tour again"
          description="A short walk through projects, agents, the orange light and the phone"
          keywords={["onboarding", "intro", "help", "guide"]}
          onClick={requestTour}
        />
      </SettingsGroup>
      {/* Plain links, no tiles (a tile marks a place in the app); the privacy policy lives in
          Privacy and support, next to what it explains. */}
      <SettingsGroup>
        <SettingRow label="Website" detail="agent.neuralhub.dev" onClick={() => platform.openExternal(SITE)} />
        <SettingRow label="Terms" onClick={() => platform.openExternal(`${SITE}/terms`)} />
        <SettingRow label="Imprint" onClick={() => platform.openExternal(`${SITE}/imprint`)} />
      </SettingsGroup>
    </Stack>
  );
}

/** The app here: its version, the service's on a desktop, and the check. */
function ThisDevice({ web }: { web: boolean }) {
  const platform = usePlatform();
  const u = useUpdates();
  const svc = u.service;
  const api = platform.updates?.service;
  const [ask, dialog] = useSwitchService({ now: () => api?.now(), whenIdle: () => api?.whenIdle(true) });
  const behind = !web && !!svc?.version && !!u.current && svc.version !== u.current;
  const status = web || !svc?.version ? null : svc.error ? (
    <Badge tone="danger">Switch failed</Badge>
  ) : svc.switching ? (
    <Badge tone="accent">Switching…</Badge>
  ) : behind ? (
    <Badge tone="warning">{svc.scheduled ? "Switches when agents are done" : "Waits for your agents"}</Badge>
  ) : null;
  return (
    <SettingsGroup
      data-setting="updates"
      title={web ? "On this device" : "Updates"}
      footer={
        web
          ? "This page comes from agent.neuralhub.dev; a newer version is offered here as soon as it is out."
          : behind
            ? `The background service still runs ${svc!.version}. It keeps your agents running and switches to ${u.current} by itself once nothing runs any more, or when you say so: your agents carry on in their conversations.`
            : "Installing an update restarts the app window only: the background service and every agent keep running."
      }
    >
      {u.installing ? (
        <div className="na-set-block">
          <Progress value={(u.progress ?? 0) * 100} label={`Installing ${u.offer?.version ?? ""}`} valueLabel={(u.progress ?? 0) >= 1 ? "Restarting" : undefined} showValue />
        </div>
      ) : (
        <SettingRow
          label={u.offer ? "Update available" : u.checkedAt && !u.error ? "Up to date" : "Updates"}
          description={
            u.error
              ? `Could not check: ${u.error}`
              : u.checkedAt
                ? `Checked at ${time(u.checkedAt)}; checks again by itself every few minutes`
                : "Checks by itself a few seconds after start and every few minutes"
          }
          keywords={["update", "check", "version", "upgrade"]}
          control={
            <Button size="sm" variant="soft" loading={u.checking} onClick={() => void checkNow()}>
              Check now
            </Button>
          }
        />
      )}
      {!web && (
        <SettingRow
          label="Background service"
          description={svc?.error ?? undefined}
          control={
            <Controls>
              {status}
              <Value>{svc?.version || "…"}</Value>
              {behind && !svc?.error && !svc?.switching && (
                <Button size="sm" variant="soft" onClick={ask}>
                  Switch now
                </Button>
              )}
              {svc?.error && (
                <Button size="sm" variant="ghost" loading={svc.switching} onClick={() => platform.updates?.service?.retry()}>
                  Retry
                </Button>
              )}
            </Controls>
          }
        />
      )}
      {dialog}
    </SettingsGroup>
  );
}

/** Updates of the host computer, from a remote: check, install, follow the restart. */
function HostUpdates({ hostName }: { hostName: string }) {
  const client = useClient();
  const { info, checking, installing, error } = useHostUpdate();
  useEffect(() => {
    void checkHostUpdate(client);
    return watchHostUpdate(client);
  }, [client]);
  const behind = info && info.service !== info.current;
  const [ask, dialog] = useSwitchService({
    now: () =>
      void client.req({ m: "host_restart" }).then(
        () => toast(`${hostName} switches to ${info?.current}…`),
        (e: Error) => toast.error(e.message),
      ),
  });
  return (
    <>
      {error && (
        <Banner tone="danger" title="Update problem">
          {error}
        </Banner>
      )}
      <SettingsGroup
        data-setting="host-updates"
        title={`On ${hostName}`}
        footer={
          `Installing updates the NeuralAgent app on ${hostName} and restarts it; agents keep running. This page reloads by itself once the computer runs the new version.` +
          (behind ? ` The service still runs ${info.service} and switches over once nothing runs any more, or when you say so.` : "")
        }
      >
        <SettingRow label="Version" control={<Value>{info?.current ?? "…"}</Value>} />
        {behind && (
          <SettingRow
            label="Background service"
            description="Your agents carry on in their conversations"
            control={
              <Controls>
                <Value>{info.service}</Value>
                <Button size="sm" variant="soft" onClick={ask}>
                  Switch now
                </Button>
              </Controls>
            }
          />
        )}
        {dialog}
        {installing ? (
          <div className="na-set-block">
            <Progress
              value={installing.progress === null ? undefined : installing.progress * 100}
              label={`Installing ${installing.version}`}
              valueLabel={installing.progress === null ? `Restarting NeuralAgent on ${hostName}` : undefined}
              showValue
            />
          </div>
        ) : info?.available ? (
          <SettingRow
            label={`Version ${info.available} is available`}
            description={info.app_running ? (info.notes ?? undefined) : `Open NeuralAgent on ${hostName} to install it`}
            control={
              <Button size="sm" disabled={!info.app_running} onClick={() => void installHostUpdate(client)}>
                Install and restart
              </Button>
            }
          />
        ) : (
          <SettingRow
            label={info ? "Up to date" : "Updates"}
            control={
              <Button size="sm" variant="soft" loading={checking} onClick={() => void checkHostUpdate(client)}>
                Check now
              </Button>
            }
          />
        )}
      </SettingsGroup>
    </>
  );
}
