import {
  Avatar,
  Button,
  ButtonLink,
  Checkbox,
  ChevronLeftIcon,
  EmptyState,
  ExclamationmarkTriangleFillIcon,
  SearchField,
  SegmentedControl,
  SettingRow,
  SettingsGroup,
  Table,
  Tag,
  TextArea,
  TrashIcon,
  toast,
  type TableColumn,
} from "fluid-goo";
import { useEffect, useRef, useState } from "react";
import { api, type Report, type ReportDetail, type ReportStatus } from "./api";
import { countryTag } from "./countries";
import type { Go } from "./Dashboard";
import { Diagnostics } from "./Diagnostics";
import { ago, date } from "./format";
import type { Polled } from "./hooks";
import { Devices } from "./Users";
import { ErrorBanner, ListSkeleton, fail, useConfirm, useNarrow } from "./ui";

const tone = (s: ReportStatus) => (s === "open" ? "danger" : s === "seen" ? "warning" : "success");
type Filter = "all" | ReportStatus;

function Detail({ id, reload, go }: { id: string; reload: () => Promise<void>; go: Go }) {
  const [d, setD] = useState<ReportDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [answer, setAnswer] = useState("");
  const [solve, setSolve] = useState(true);
  const [ask, confirm] = useConfirm();
  const marked = useRef<string | null>(null);

  useEffect(() => {
    let live = true;
    setD(null);
    setError(null);
    void (async () => {
      try {
        let r = await api.report(id);
        if (!live) return;
        // Opening an open report marks it as seen.
        if (r.report.status === "open" && marked.current !== id) {
          marked.current = id;
          try {
            const upd = await api.updateReport(id, { status: "seen" });
            r = { ...r, report: { ...r.report, ...upd } };
            void reload();
          } catch {
            /* stays open */
          }
        }
        if (!live) return;
        setD(r);
        setNote(r.report.note ?? "");
      } catch (e) {
        if (live) setError((e as Error).message);
      }
    })();
    return () => {
      live = false;
    };
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  const update = async (patch: { status?: ReportStatus; note?: string }, done: string) => {
    setBusy(true);
    try {
      const upd = await api.updateReport(id, patch);
      setD((cur) => (cur ? { ...cur, report: { ...cur.report, ...upd } } : cur));
      toast(done);
      await reload();
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  };

  const sendAnswer = async () => {
    setBusy(true);
    try {
      const status: ReportStatus = solve ? "solved" : "seen";
      const res = await api.replyReport(id, answer.trim(), status);
      setD((cur) => (cur ? { ...cur, answers: res.answers, report: { ...cur.report, status } } : cur));
      setAnswer("");
      toast("Answer sent to the reporter");
      await reload();
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  };

  const back = <div><Button size="sm" variant="glass" leadingIcon={<ChevronLeftIcon />} onClick={() => go("reports")}>All reports</Button></div>;
  if (error) return <div className="na-admin__stack">{back}<ErrorBanner title="Could not load the report" message={error} /></div>;
  if (!d) return <div className="na-admin__stack">{back}<ListSkeleton rows={3} label="Loading report" /></div>;
  const r = d.report;
  const subject = encodeURIComponent(`Re: ${r.id}`);
  return (
    <div className="na-admin__stack">
      {back}
      <div>
        <p className="na-admin__tags"><code>{r.id}</code><Tag size="sm" tone={tone(r.status)}>{r.status}</Tag></p>
        <h2 className="na-admin__title">{r.summary || "(no summary)"}</h2>
        {r.details && <p className="na-admin__details">{r.details}</p>}
      </div>

      <SettingsGroup title="Report">
        <SettingRow label="App" control={r.app || "—"} />
        <SettingRow label="Version" control={r.version || "—"} />
        <SettingRow label="OS" control={r.os || "—"} />
        <SettingRow label="Country" control={countryTag(r.country)} />
        <SettingRow label="Sent" control={date(r.created_at)} />
        <SettingRow label="Updated" control={ago(r.updated_at)} />
        <SettingRow
          label="Reporter"
          description={r.email ? undefined : "Anonymous, no contact address."}
          control={r.email ? <ButtonLink size="sm" href={`mailto:${r.email}?subject=${subject}`}>Reply to {r.email}</ButtonLink> : undefined}
        />
      </SettingsGroup>

      <SettingsGroup title="Answers">
        {d.answers.map((a) => (
          <SettingRow key={`${a.at}-${a.text.slice(0, 12)}`} label={<span className="na-admin__details">{a.text}</span>} description={`${a.author ?? "admin"} · ${ago(a.at)}`} />
        ))}
        {r.user_id ? (
          <div className="na-admin__block na-admin__form">
            <TextArea
              label="Answer to the reporter"
              description="Shown in their app, with a push."
              value={answer}
              onChange={(e) => setAnswer(e.target.value)}
              placeholder="What should they know?"
            />
            <Checkbox checked={solve} onCheckedChange={setSolve} label="Mark as solved" />
            <div><Button loading={busy} disabled={!answer.trim()} onClick={() => void sendAnswer()}>Send answer</Button></div>
          </div>
        ) : (
          <SettingRow label={<span className="na-admin__dim">Sent without signing in: it cannot be answered in the app.</span>} />
        )}
      </SettingsGroup>

      <SettingsGroup title="Status and note">
        <div className="na-admin__block na-admin__form">
          <SegmentedControl
            aria-label="Status"
            fullWidth
            value={r.status}
            onValueChange={(s) => void update({ status: s }, `Marked ${s}`)}
            options={[{ value: "open", label: "Open" }, { value: "seen", label: "Seen" }, { value: "solved", label: "Solved" }]}
          />
          <TextArea label="Admin note (private)" value={note} onChange={(e) => setNote(e.target.value)} placeholder="What did you find, what did you answer?" />
          <div className="na-admin__actions">
            <Button loading={busy} disabled={note === (r.note ?? "")} onClick={() => void update({ note }, "Note saved")}>Save note</Button>
            <Button
              variant="danger"
              leadingIcon={<TrashIcon />}
              onClick={() =>
                ask({
                  title: `Delete ${r.id}?`,
                  message: "The report, its answers and diagnostics are removed. This cannot be undone.",
                  label: "Delete",
                  run: async () => {
                    await api.deleteReport(r.id);
                    toast("Deleted");
                    await reload();
                    go("reports");
                  },
                })
              }
            >
              Delete report
            </Button>
          </div>
        </div>
      </SettingsGroup>

      {d.account && (
        <>
          <SettingsGroup title="Account">
            <SettingRow
              label={<span className="na-admin__who"><Avatar name={d.account.user.name || d.account.user.email} src={d.account.user.avatar ?? undefined} size="sm" />{d.account.user.name || d.account.user.email}</span>}
              description={`${d.account.user.email} · ${d.account.user.status} · ${d.account.devices.length} devices`}
              onClick={() => go("users", d.account!.user.id)}
            />
          </SettingsGroup>
          <Devices userId={d.account.user.id} />
        </>
      )}

      <Diagnostics data={r.diagnostics} name={r.id} />
      {confirm}
    </div>
  );
}

export function Reports({ list, sub, go }: { list: Polled<Report[]>; sub: string; go: Go }) {
  const [filter, setFilter] = useState<Filter>("open");
  const [q, setQ] = useState("");
  const narrow = useNarrow();
  if (sub) return <Detail id={sub} reload={list.reload} go={go} />;
  if (list.error && !list.data) return <ErrorBanner title="Could not load reports" message={list.error} onRetry={() => void list.reload()} />;
  if (!list.data) return <ListSkeleton label="Loading reports" />;
  const needle = q.trim().toLowerCase();
  const rows = list.data.filter(
    (r) => (filter === "all" || r.status === filter) && (!needle || [r.id, r.summary, r.details, r.email, r.app, r.version, r.os].some((s) => s?.toLowerCase().includes(needle))),
  );
  const meta = (r: Report) => `${r.id} · ${r.email || "anonymous"} · ${r.app ?? "app"} ${r.version ?? ""} · ${r.os ?? ""} · ${countryTag(r.country)} · ${ago(r.created_at)}`;
  const columns: TableColumn<Report>[] = narrow
    ? [
        {
          key: "report",
          header: "Report",
          sortValue: (r) => r.created_at,
          render: (r) => (
            <span className="na-admin__cell">
              <span className="na-admin__cell-title">{r.summary || "(no summary)"} <Tag size="sm" tone={tone(r.status)}>{r.status}</Tag></span>
              <span className="na-admin__cell-sub">{meta(r)}</span>
            </span>
          ),
        },
      ]
    : [
        { key: "summary", header: "Summary", render: (r) => <span className="na-admin__cell-title">{r.summary || "(no summary)"}</span>, sortValue: (r) => r.summary },
        { key: "status", header: "Status", render: (r) => <Tag size="sm" tone={tone(r.status)}>{r.status}</Tag>, sortValue: (r) => r.status },
        { key: "from", header: "From", muted: true, render: (r) => r.email || "anonymous" },
        { key: "app", header: "App", muted: true, render: (r) => `${r.app ?? "app"} ${r.version ?? ""}`.trim(), sortValue: (r) => r.version ?? "" },
        { key: "os", header: "OS", muted: true, render: (r) => r.os ?? "—" },
        { key: "country", header: "Country", muted: true, render: (r) => countryTag(r.country) },
        { key: "at", header: "Sent", align: "end", muted: true, sortValue: (r) => r.created_at, render: (r) => ago(r.created_at) },
      ];
  return (
    <div className="na-admin__stack">
      <div className="na-admin__toolbar">
        <SearchField value={q} onChange={(e) => setQ(e.target.value)} onClear={() => setQ("")} placeholder="Search reports" aria-label="Search reports" wrapperClassName="na-admin__grow" />
        <SegmentedControl
          size="sm"
          aria-label="Status"
          value={filter}
          onValueChange={setFilter}
          options={[{ value: "open", label: "Open" }, { value: "seen", label: "Seen" }, { value: "solved", label: "Solved" }, { value: "all", label: "All" }]}
        />
      </div>
      <Table
        aria-label="Reports"
        columns={columns}
        data={rows}
        rowKey={(r) => r.id}
        defaultSort={{ key: narrow ? "report" : "at", direction: "desc" }}
        onRowClick={(r) => go("reports", r.id)}
        empty={
          <EmptyState
            size="sm"
            icon={<ExclamationmarkTriangleFillIcon />}
            title="No reports"
            description={filter === "open" ? "Nothing open. Reports sent from the app show up here." : "No reports match."}
          />
        }
      />
    </div>
  );
}
