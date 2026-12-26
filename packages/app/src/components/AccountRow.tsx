// The person at the foot of the desktop sidebar: portrait (Google/GitHub photo when the relay
// knows it, else a monogram) and name, one line like the rows above. One click opens Settings, where
// the account, remote access, the version and sign-out live. While a remote sign-in waits for
// approval, a second line says so (orange: it needs you).
import { AgentStatusWord, Avatar, GearIcon, LaptopIcon } from "fluid-goo";
import { useDaemon, usePlatform } from "../lib/store";

export function AccountRow({ active, onSettings }: { active?: boolean; onSettings: () => void }) {
  const platform = usePlatform();
  const account = useDaemon((c) => c.state?.remote.account);
  const pending = useDaemon((c) => c.state?.remote.status === "pending") && platform.kind === "desktop";
  const name = account?.name || account?.email || "This computer";
  const detail = account ? account.email : "Only on this computer";
  return (
    <button type="button" className="na-account" onClick={onSettings} aria-label={`${name}${pending ? ", a sign-in waits for approval" : ""}, settings`} aria-current={active ? "page" : undefined} data-active={active || undefined} title={`Settings · ${detail}`}>
      {account ? (
        <Avatar name={name} src={account.avatar ?? undefined} size="xs" color="auto" />
      ) : (
        // Nobody is signed in: the computer itself, not a person's initial.
        <span className="na-account__computer" aria-hidden>
          <LaptopIcon size={13} />
        </span>
      )}
      <span className="na-account__text">
        <span className="na-account__name">{name}</span>
        {pending && (
          <AgentStatusWord status="needs" className="na-account__detail">
            Approve sign-in
          </AgentStatusWord>
        )}
      </span>
      <GearIcon className="na-account__gear" size={16} />
    </button>
  );
}
