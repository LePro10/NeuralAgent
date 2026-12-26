// The running version, which becomes the Update action when a new one is out (lib/updates.ts).
// Desktop: under the account at the sidebar's foot. Phones: on the Settings page (`phone`).
//
// Without an update the sidebar says nothing (the version is in Settings → About); the phone has one
// quiet line ("NeuralAgent 0.3.2") that opens "what's new in this version". With one, it is the one
// tinted button of the sidebar: "Update to 0.4.0".
import { ArrowDownIcon, Button, ExclamationmarkTriangleFillIcon } from "fluid-goo";
import { openUpdateDialog, useUpdates } from "../lib/updates";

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
