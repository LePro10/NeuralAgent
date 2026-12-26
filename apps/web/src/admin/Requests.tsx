import { Answers } from "@neuralagent/ui";
import { Avatar, Button, CheckmarkIcon, EmptyState, SettingRow, SettingsGroup, Tag, TrayIcon, XmarkIcon } from "fluid-goo";
import { api, type User } from "./api";
import { ago } from "./format";
import type { Polled } from "./hooks";
import { ErrorBanner, ListSkeleton, useAction } from "./ui";

export function Requests({ users }: { users: Polled<User[]> }) {
  const { busy, run } = useAction(users.reload);
  if (users.error && !users.data) return <ErrorBanner title="Could not load requests" message={users.error} onRetry={() => void users.reload()} />;
  if (!users.data) return <ListSkeleton label="Loading requests" />;
  const pending = users.data.filter((u) => u.status === "pending").sort((a, b) => a.created_at - b.created_at);
  if (pending.length === 0) return <EmptyState icon={<TrayIcon />} title="No open requests" description="New access requests show up here." />;

  return (
    <SettingsGroup title={`Access requests · ${pending.length}`}>
      {pending.map((u) => (
        <SettingRow
          key={u.id}
          className="na-admin__request"
          label={<span className="na-admin__who"><Avatar name={u.name || u.email} src={u.avatar ?? undefined} size="sm" />{u.name || u.email}</span>}
          description={
            <>
              {u.email} · {u.provider} · requested {ago(u.created_at)}
              {u.message && <q className="na-admin__quote">{u.message}</q>}
            </>
          }
          control={
            <span className="na-admin__actions">
              <Answers
                yes={<Button size="sm" leadingIcon={<CheckmarkIcon />} loading={busy === `approve${u.id}`} onClick={() => void run(`approve${u.id}`, () => api.userAction(u.id, "approve"), "Approved")}>Approve</Button>}
                out={<Button size="sm" variant="danger" leadingIcon={<XmarkIcon />} loading={busy === `deny${u.id}`} onClick={() => void run(`deny${u.id}`, () => api.userAction(u.id, "deny"), "Denied")}>Deny</Button>}
              />
            </span>
          }
        />
      ))}
    </SettingsGroup>
  );
}

export const statusTag = (s: User["status"]) => (
  <Tag size="sm" tone={s === "approved" ? "success" : s === "pending" ? "warning" : "danger"}>{s}</Tag>
);
