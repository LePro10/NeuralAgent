import { Button, CopyIcon, DownloadIcon, SettingRow, SettingsGroup, toast } from "fluid-goo";

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

function scalar(v: unknown): string {
  if (v === null || v === undefined) return "—";
  if (typeof v === "object") {
    try {
      return JSON.stringify(v);
    } catch {
      return "[unprintable]";
    }
  }
  return String(v);
}

function Rows({ obj }: { obj: Record<string, unknown> }) {
  return (
    <dl className="na-admin__kv">
      {Object.entries(obj).map(([k, v]) => (
        <div key={k} className="na-admin__kv-row">
          <dt title={k}>{k}</dt>
          <dd>{isObj(v) ? <Rows obj={v} /> : scalar(v)}</dd>
        </div>
      ))}
    </dl>
  );
}

function Value({ v }: { v: unknown }) {
  if (Array.isArray(v)) {
    if (v.length === 0) return <p className="na-admin__dim">Empty.</p>;
    if (v.every((x) => typeof x === "string")) return <pre className="na-admin__pre">{(v as string[]).join("\n")}</pre>;
    return (
      <ul className="na-admin__items">
        {v.map((x, i) => (
          <li key={i}>{isObj(x) ? Object.entries(x).map(([k, val]) => `${k}: ${scalar(val)}`).join(" · ") : scalar(x)}</li>
        ))}
      </ul>
    );
  }
  if (isObj(v)) return Object.keys(v).length ? <Rows obj={v} /> : <p className="na-admin__dim">Empty.</p>;
  return <p>{scalar(v)}</p>;
}

/** Generic viewer: one group per top-level key, plus copy and download. */
export function Diagnostics({ data, name }: { data: unknown; name: string }) {
  const json = (() => {
    try {
      return JSON.stringify(data, null, 2) ?? "null";
    } catch {
      return "null";
    }
  })();
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(json);
      toast("Copied");
    } catch {
      toast.danger("Copy failed");
    }
  };
  const download = () => {
    const url = URL.createObjectURL(new Blob([json], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `${name}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };
  if (data === null || data === undefined) {
    return (
      <SettingsGroup title="Diagnostics">
        <SettingRow label={<span className="na-admin__dim">No diagnostics attached.</span>} />
      </SettingsGroup>
    );
  }
  const sections = isObj(data) ? Object.entries(data) : [["data", data] as [string, unknown]];
  return (
    <div className="na-admin__stack">
      <div className="na-admin__actions">
        <Button size="sm" variant="glass" leadingIcon={<CopyIcon />} onClick={() => void copy()}>Copy JSON</Button>
        <Button size="sm" variant="glass" leadingIcon={<DownloadIcon />} onClick={download}>Download JSON</Button>
      </div>
      {sections.map(([k, v]) => (
        <SettingsGroup key={k} title={k}>
          <div className="na-admin__block"><Value v={v} /></div>
        </SettingsGroup>
      ))}
    </div>
  );
}
