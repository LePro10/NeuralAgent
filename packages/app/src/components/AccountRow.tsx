// The person at the foot of the desktop sidebar: portrait (Google/GitHub photo when the relay
// knows it, else a monogram), name and one quiet line. One click opens Settings, where the
// account, remote access and sign-out live. While a remote sign-in waits for approval, the quiet
// line says so (orange: it needs you), and nothing else changes.
import { AgentStatusWord, Avatar, GearIcon } from "fluid-goo";
import { useDaemon, usePlatform } from "../lib/store";

export function AccountRow({ active, onSettings }: { active?: boolean; onSettings: () => void }) {
  const platform = usePlatform();
  const account = useDaemon((c) => c.state?.remote.account);
  const pending = useDaemon((c) => c.state?.remote.status === "pending") && platform.kind === "desktop";
  const name = account?.name || account?.email || "This computer";
  const detail = account ? account.email : "Local only";
  return (
    <button type="button" className="na-account" onClick={onSettings} aria-label={`${name}${pending ? ", a sign-in waits for approval" : ""}, settings`} aria-current={active ? "page" : undefined} data-active={active || undefined}>
      <Avatar name={name} src={account?.avatar ?? undefined} size="sm" color={account ? "auto" : "gray"} />
      <span className="na-account__text">
        <span className="na-account__name">{name}</span>
        {pending ? (
          <AgentStatusWord status="needs" className="na-account__detail">
            Approve sign-in
          </AgentStatusWord>
        ) : (
          <span className="na-account__detail">{detail}</span>
        )}
      </span>
      <GearIcon className="na-account__gear" size={16} />
    </button>
  );
}
