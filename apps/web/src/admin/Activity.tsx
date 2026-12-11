import { ClockArrowCirclepathIcon, EmptyState, SearchField, Table, Tag, type TableColumn } from "fluid-goo";
import { useState } from "react";
import { api, type AuditEntry } from "./api";
import { ago, date } from "./format";
import { usePolled } from "./hooks";
import { ErrorBanner, ListSkeleton, useNarrow } from "./ui";

const what = (a: AuditEntry) => [a.target, a.detail].filter(Boolean).join(" · ") || "—";

export function Activity() {
  const log = usePolled(() => api.audit(), 30_000);
  const [q, setQ] = useState("");
  const narrow = useNarrow();
  if (log.error && !log.data) return <ErrorBanner title="Could not load the activity log" message={log.error} onRetry={() => void log.reload()} />;
  if (!log.data) return <ListSkeleton label="Loading activity" />;
  const needle = q.trim().toLowerCase();
  const rows = needle ? log.data.filter((a) => [a.actor, a.action, a.target, a.detail].some((s) => s?.toLowerCase().includes(needle))) : log.data;

  const columns: TableColumn<AuditEntry>[] = narrow
    ? [
        {
          key: "entry",
          header: "Entry",
          render: (a) => (
            <span className="na-admin__cell">
              <span className="na-admin__cell-title"><Tag size="sm">{a.action}</Tag> <span className="na-admin__dim">{a.actor}</span></span>
              <span className="na-admin__cell-sub">{what(a)}</span>
              <span className="na-admin__cell-sub">{ago(a.at)}</span>
            </span>
          ),
        },
      ]
    : [
        { key: "at", header: "When", muted: true, sortValue: (a) => a.at, render: (a) => <span title={date(a.at)}>{ago(a.at)} · {date(a.at)}</span> },
        { key: "action", header: "Action", render: (a) => <Tag size="sm">{a.action}</Tag> },
        { key: "actor", header: "By", muted: true },
        { key: "what", header: "What", render: (a) => <span className="na-admin__wrap">{what(a)}</span> },
      ];

  return (
    <div className="na-admin__stack">
      <SearchField value={q} onChange={(e) => setQ(e.target.value)} onClear={() => setQ("")} placeholder="Filter activity" aria-label="Filter activity" />
      <Table
        aria-label="Activity log"
        columns={columns}
        data={rows}
        rowKey={(a) => `${a.at}-${a.actor}-${a.action}-${a.target ?? ""}`}
        empty={<EmptyState size="sm" icon={<ClockArrowCirclepathIcon />} title="Nothing here" description="Admin actions are logged here." />}
      />
    </div>
  );
}
