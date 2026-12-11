// Phones: when the computer has been out of reach for a few seconds, one calm notice says why
// ("No internet connection", "Can't reach Mac mini") with a way to try again. Short drops (the
// phone waking up) never show it: App.tsx decides when. Over the tabs it is the tab bar's
// accessory (PhoneApp); on an agent's screen it stands on the composer.
import { ArrowClockwiseIcon, Banner, Button } from "fluid-goo";
import { createContext, useContext, useEffect, useState } from "react";
import { useClient, useDaemon } from "../../lib/store";

function useOnline() {
  const [online, setOnline] = useState(() => (typeof navigator === "undefined" ? true : navigator.onLine));
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);
  return online;
}

/** Why the computer is out of reach, in two short lines. */
export function useConnectionWords(): { title: string; detail: string } {
  const host = useDaemon((c) => c.host?.name) ?? "your computer";
  const status = useDaemon((c) => c.status);
  const online = useOnline();
  if (!online) return { title: "No internet connection", detail: "Your agents keep working on the computer." };
  if (status === "connecting") return { title: `Connecting to ${host}`, detail: "Your agents keep working meanwhile." };
  return { title: `Can't reach ${host}`, detail: "Your agents keep working on it." };
}

/**
 * The notice as a banner (the agent screen's dock): the same words and "Try again" as over the
 * tabs, and as calm. Not orange: orange says an agent needs you, and nothing here is about one.
 */
export function ConnectionNotice() {
  const client = useClient();
  const { title } = useConnectionWords();
  return (
    <Banner
      size="sm"
      variant="material"
      tone="neutral"
      layout="inline"
      icon={false}
      title={title}
      actions={
        <Button size="sm" variant="soft" leadingIcon={<ArrowClockwiseIcon />} onClick={() => client.poke()}>
          Try again
        </Button>
      }
    />
  );
}

/** The computer is out of reach (App.tsx decides when, after a few seconds): pages offer nothing that needs it. */
export const OfflineContext = createContext(false);
export const useOffline = () => useContext(OfflineContext);
