// The running version, which becomes the Update action when a new one is out (lib/updates.ts).
// Desktop: under the account at the sidebar's foot. Phones: on the Settings page (`phone`).
//
// Without an update the sidebar says nothing (the version is in Settings → About); the phone has one
// quiet line ("NeuralAgent 0.3.2") that opens "what's new in this version". With one, it is the one
// tinted button of the sidebar: "Update to 0.4.0".
// Installed, but the background service still runs the old version because agents live in it:
// "Finish the update".
import { ArrowClockwiseIcon, ArrowDownIcon, Button, ClockIcon, ExclamationmarkTriangleFillIcon } from "fluid-goo";
import { switchCost, waitNote } from "../lib/serviceSwitch";
import { useDaemon, usePlatform } from "../lib/store";
import { openUpdateDialog, useUpdates } from "../lib/updates";
import { useSwitchService } from "./SwitchDialog";

/** `phone`: touch size, hugging its text. `onOpen` runs before the dialog opens. */
export function UpdateBadge({ phone, onOpen }: { phone?: boolean; onOpen?: () => void }) {
  const u = useUpdates();
  if (!u.kind || !u.current) return null;
  const web = u.kind === "web";

  if (u.offer) {
    const label = u.installing ? `Updating ${Math.round((u.progress ?? 0) * 100)} %` : web ? "Reload to update" : `Update to ${u.offer.version}`;
    const title = web ? "A new version is ready: reload to update" : `NeuralAgent ${u.offer.version} is available`;
    return (
      <Button
        variant="tinted"
        size={phone ? "md" : "sm"}
        fullWidth={!phone}
        leadingIcon={<ArrowDownIcon />}
        title={title}
        className={phone ? "self-start" : undefined}
        onClick={() => (onOpen?.(), openUpdateDialog("offer"))}
      >
        {label}
      </Button>
    );
  }

  if (u.service && !u.service.error && (u.service.waiting || u.service.switching)) return <FinishUpdate phone={phone} />;

  const failed = !!u.service?.error;
  if (!phone && !failed) return null;
  return (
    <button
      type="button"
      className="na-version"
      data-phone={phone || undefined}
      data-failed={failed || undefined}
      title={failed ? "The background service did not switch to this version" : u.build ? `Build ${u.build}` : "What's new in this version"}
      onClick={() => (onOpen?.(), openUpdateDialog("current"))}
    >
      {failed && <ExclamationmarkTriangleFillIcon size={13} />}
      <span>{web ? `NeuralAgent ${u.current} · web` : `NeuralAgent ${u.current}`}</span>
    </button>
  );
}

/** The new version waits for the running agents: one tap switches, and they carry on. */
function FinishUpdate({ phone }: { phone?: boolean }) {
  const api = usePlatform().updates?.service;
  const { service, current } = useUpdates();
  const [ask, dialog] = useSwitchService({ now: () => api?.now(), whenIdle: () => api?.whenIdle(true) });
  const waits = useDaemon((c) => (service?.scheduled ? waitNote(switchCost(Object.values(c.state?.sessions ?? {}))) : ""));
  if (!service) return null;
  const scheduled = service.scheduled && !service.switching;
  return (
    <>
      <Button
        variant={scheduled ? "ghost" : "tinted"}
        size={phone ? "md" : "sm"}
        fullWidth={!phone}
        leadingIcon={scheduled ? <ClockIcon /> : <ArrowClockwiseIcon />}
        loading={service.switching}
        title={`NeuralAgent ${current} is installed; the background service still runs ${service.version}`}
        className={phone ? "self-start" : undefined}
        onClick={ask}
      >
        {service.switching ? "Switching…" : scheduled ? "Updates when all is done" : "Finish the update"}
      </Button>
      {!service.switching && <p className="na-side__note">{scheduled ? `${waits ? `${waits} ` : ""}Tap to switch now.` : "Your agents carry on where they were."}</p>}
      {dialog}
    </>
  );
}
