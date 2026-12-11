import {
  Avatar,
  Button,
  ChevronLeftIcon,
  EmptyState,
  IphoneIcon,
  LaptopIcon,
  NosignIcon,
  PersonIcon,
  SearchField,
  SegmentedControl,
  SettingRow,
  SettingsGroup,
  Skeleton,
  Switch,
  Table,
  Tag,
  TrashIcon,
  toast,
  type TableColumn,
} from "fluid-goo";
import { useEffect, useState } from "react";
import { api, type Device, type Report, type User } from "./api";
import { countryTag } from "./countries";
import type { Go } from "./Dashboard";
import { ago, bytes, date } from "./format";
import type { Polled } from "./hooks";
import { statusTag } from "./Requests";
import { ErrorBanner, ListSkeleton, useAction, useConfirm, useNarrow } from "./ui";

/** The devices of one user, each with Remove (asks first). */
export function Devices({ userId, onChange }: { userId: string; onChange?: () => Promise<void> }) {
  const [devices, setDevices] = useState<Device[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ask, confirm] = useConfirm();
  const load = () => api.devices(userId).then((d) => (setError(null), setDevices(d)), (e) => setError((e as Error).message));
  useEffect(() => {
    setDevices(null);
    void load();
  }, [userId]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <SettingsGroup title={`Devices${devices ? ` · ${devices.length}` : ""}`}>
      {error && <SettingRow label={<ErrorBanner title="Could not load devices" message={error} onRetry={() => void load()} />} />}
      {!error && !devices && <SettingRow label={<Skeleton height={20} width="60%" shape="block" label="Loading devices" />} />}
      {devices?.length === 0 && <SettingRow label={<span className="na-admin__dim">No devices.</span>} />}
      {devices?.map((d) => (
        <SettingRow
          key={d.id}
          icon={d.platform === "ios" || d.platform === "android" ? <IphoneIcon /> : <LaptopIcon />}
          iconColor={d.online ? "green" : "gray"}
          label={d.name}
          description={[
            d.platform,
            d.kind,
            d.version && `v${d.version}`,
            d.os,
            countryTag(d.country),
            `${bytes(d.bytes ?? 0)} traffic`,
            d.online ? "online" : `seen ${ago(d.last_seen)}`,
          ].filter(Boolean).join(" · ")}
          control={
            <Button
              size="sm"
              variant="plain"
              aria-label={`Remove ${d.name}`}
              leadingIcon={<TrashIcon />}
              onClick={() =>
                ask({
                  title: `Remove ${d.name}?`,
                  message: "The device is signed out and has to pair again.",
                  label: "Remove",
                  run: async () => {
                    await api.deleteDevice(d.id);
                    toast("Removed");
                    await load();
                    await onChange?.();
                  },
                })
              }
            />
          }
        />
      ))}
      {confirm}
    </SettingsGroup>
  );
}

type Filter = "all" | User["status"];

const lastLine = (u: User) => `${u.email} · ${countryTag(u.country)} · ${u.devices} devices (${u.online} online) · seen ${ago(u.last_seen)}`;

function List({ users, me, go }: { users: User[]; me: string; go: Go }) {
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const narrow = useNarrow();
  const needle = q.trim().toLowerCase();
  const rows = users.filter((u) => (filter === "all" || u.status === filter) && (!needle || `${u.name} ${u.email}`.toLowerCase().includes(needle)));

  const tags = (u: User) => (
    <>
      {statusTag(u.status)}
      {u.is_admin && <Tag size="sm" tone="accent">admin</Tag>}
      {u.id === me && <Tag size="sm">you</Tag>}
    </>
  );
  const who = (u: User, sub: string) => (
    <span className="na-admin__who">
      <Avatar name={u.name || u.email} src={u.avatar ?? undefined} size="sm" />
      <span className="na-admin__cell">
        <span className="na-admin__cell-title">{u.name || u.email} {tags(u)}</span>
        <span className="na-admin__cell-sub">{sub}</span>
      </span>
    </span>
  );
  const columns: TableColumn<User>[] = narrow
    ? [{ key: "user", header: "User", sortValue: (u) => (u.name || u.email).toLowerCase(), render: (u) => who(u, lastLine(u)) }]
    : [
        { key: "user", header: "User", sortValue: (u) => (u.name || u.email).toLowerCase(), render: (u) => who(u, u.email) },
        { key: "country", header: "Country", muted: true, sortValue: (u) => u.country ?? "", render: (u) => countryTag(u.country) },
        { key: "platforms", header: "Platform", muted: true, render: (u) => (u.platforms ?? []).join(", ") || "—" },
        { key: "devices", header: "Devices", align: "end", sortValue: (u) => u.devices, render: (u) => `${u.devices} (${u.online} online)` },
        { key: "bytes", header: "Traffic", align: "end", muted: true, sortValue: (u) => u.bytes, render: (u) => bytes(u.bytes) },
        { key: "seen", header: "Last seen", align: "end", muted: true, sortValue: (u) => u.last_seen ?? 0, render: (u) => ago(u.last_seen) },
      ];

  return (
    <div className="na-admin__stack">
      <div className="na-admin__toolbar">
        <SearchField value={q} onChange={(e) => setQ(e.target.value)} onClear={() => setQ("")} placeholder="Search name or email" aria-label="Search users" wrapperClassName="na-admin__grow" />
        <SegmentedControl
          size="sm"
          aria-label="Status"
          value={filter}
          onValueChange={setFilter}
          options={[
            { value: "all", label: "All" },
            { value: "approved", label: "Approved" },
            { value: "pending", label: "Pending" },
            { value: "blocked", label: "Blocked" },
            { value: "denied", label: "Denied" },
          ]}
        />
      </div>
      <Table
        aria-label="Users"
        columns={columns}
        data={rows}
        rowKey={(u) => u.id}
        onRowClick={(u) => go("users", u.id)}
        empty={<EmptyState size="sm" icon={<PersonIcon />} title="No users match" description="Change the search or the status filter." />}
      />
    </div>
  );
}

function Detail({ id, users, reports, me, go }: { id: string; users: Polled<User[]>; reports: Report[]; me: string; go: Go }) {
  const { busy, run } = useAction(users.reload);
  const [ask, confirm] = useConfirm();
  const u = users.data?.find((x) => x.id === id);
  const back = <Button size="sm" variant="glass" leadingIcon={<ChevronLeftIcon />} onClick={() => go("users")}>All users</Button>;
  if (!u) {
    return (
      <div className="na-admin__stack">
        <div>{back}</div>
        <EmptyState icon={<NosignIcon />} title="User not found" description="This account no longer exists." />
      </div>
    );
  }
  const mine = reports.filter((r) => r.user_id === u.id);
  return (
    <div className="na-admin__stack">
      <div>{back}</div>
      <div className="na-admin__headline">
        <Avatar name={u.name || u.email} src={u.avatar ?? undefined} size="lg" />
        <div>
          <h2 className="na-admin__title">{u.name || u.email}</h2>
          <p className="na-admin__tags">
            {statusTag(u.status)}
            {u.is_admin && <Tag size="sm" tone="accent">admin</Tag>}
            {u.id === me && <Tag size="sm">you</Tag>}
          </p>
        </div>
      </div>

      <SettingsGroup title="Account">
        <SettingRow label="Email" control={<span className="na-admin__wrap">{u.email}</span>} />
        <SettingRow label="Sign-in" control={u.provider} />
        <SettingRow label="Country" control={countryTag(u.country)} />
        <SettingRow label="Platforms" control={(u.platforms ?? []).join(", ") || "none"} />
        <SettingRow label="Traffic" control={bytes(u.bytes)} />
        <SettingRow label="Requested" control={date(u.created_at)} />
        <SettingRow label="Last seen" control={ago(u.last_seen)} />
        {u.message && <SettingRow label="Message" description={u.message} />}
      </SettingsGroup>

      <SettingsGroup title="Access">
        <SettingRow
          label="Remote access"
          description="Lets this account use the phone remote."
          control={<Switch aria-label="Remote access" checked={u.remote} disabled={busy === `remote${u.id}`} onCheckedChange={(v) => void run(`remote${u.id}`, () => api.userAction(u.id, v ? "remote_on" : "remote_off"))} />}
        />
        <SettingRow
          label={u.status === "blocked" ? "Unblock" : "Block"}
          description={u.status === "blocked" ? "Lets this account sign in again." : "Signs this account out and keeps it from signing in."}
          control={
            u.status === "blocked" ? (
              <Button size="sm" variant="glass" loading={busy === `block${u.id}`} onClick={() => void run(`block${u.id}`, () => api.userAction(u.id, "unblock"), "Unblocked")}>Unblock</Button>
            ) : (
              <Button size="sm" variant="glass" loading={busy === `block${u.id}`} onClick={() => void run(`block${u.id}`, () => api.userAction(u.id, "block"), "Blocked")}>Block</Button>
            )
          }
        />
        <SettingRow
          label="Delete user"
          description="Removes the account and all of its devices."
          control={
            <Button
              size="sm"
              variant="danger"
              leadingIcon={<TrashIcon />}
              onClick={() =>
                ask({
                  title: `Delete ${u.name || u.email}?`,
                  message: "The account and its devices are removed. This cannot be undone.",
                  label: "Delete",
                  run: async () => {
                    await api.deleteUser(u.id);
                    toast("Deleted");
                    go("users");
                    await users.reload();
                  },
                })
              }
            >
              Delete
            </Button>
          }
        />
      </SettingsGroup>

      <Devices userId={u.id} onChange={users.reload} />

      <SettingsGroup title={`Reports · ${mine.length}`}>
        {mine.length === 0 && <SettingRow label={<span className="na-admin__dim">None.</span>} />}
        {mine.map((r) => (
          <SettingRow key={r.id} label={r.summary || "(no summary)"} description={`${r.id} · ${ago(r.created_at)}`} detail={r.status} onClick={() => go("reports", r.id)} />
        ))}
      </SettingsGroup>
      {confirm}
    </div>
  );
}

export function Users({ users, reports, me, sub, go }: { users: Polled<User[]>; reports: Report[]; me: string; sub: string; go: Go }) {
  if (users.error && !users.data) return <ErrorBanner title="Could not load users" message={users.error} onRetry={() => void users.reload()} />;
  if (!users.data) return <ListSkeleton label="Loading users" />;
  if (sub) return <Detail id={sub} users={users} reports={reports} me={me} go={go} />;
  return <List users={users.data} me={me} go={go} />;
}
