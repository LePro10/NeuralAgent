// Settings → Privacy and support → "Your reports": the problem reports sent from this account and
// the answers the NeuralAgent team wrote back (D91). Shown only when signed in to Remote and the
// computer's service knows `reports_mine`.
import { Badge, Banner, SettingsGroup, Skeleton } from "fluid-goo";
import { useEffect, useState } from "react";
import { reportDate, reportsMine, reportsSupported, type MyReport } from "../../lib/reports";
import { useClient, useDaemon } from "../../lib/store";

const tone = (s: MyReport["status"]) => (s === "solved" ? "success" : s === "seen" ? "warning" : "neutral");

export function YourReports() {
  const client = useClient();
  const account = useDaemon((c) => c.state?.remote.account);
  const supported = useDaemon((c) => (c.status === "open" ? reportsSupported(c) : false));
  const [reports, setReports] = useState<MyReport[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!account || !supported) return;
    let live = true;
    reportsMine(client)
      .then((r) => live && setReports(r))
      .catch((e: Error) => live && setError(e.message));
    return () => {
      live = false;
    };
  }, [client, account, supported]);

  if (!account || !supported) return null;
  if (error)
    return (
      <Banner tone="neutral" variant="plain">
        Could not load your reports: {error}
      </Banner>
    );
  if (!reports)
    return (
      <SettingsGroup title="Your reports">
        <div className="na-set-block">
          <Skeleton lines={2} label="Loading your reports" />
        </div>
      </SettingsGroup>
    );
  if (reports.length === 0) return null;

  return (
    <SettingsGroup data-setting="reports" title="Your reports" footer="Answers from the NeuralAgent team appear here and arrive as a notification.">
      {reports.map((r) => (
        <div key={r.id} className="na-set-note">
          <div className="na-set-note__head">
            <span className="na-set-note__text">{r.summary}</span>
            <Badge tone={tone(r.status)}>{r.status}</Badge>
          </div>
          <div className="na-set-note__meta">
            {r.id} · {reportDate(r.created_at)}
          </div>
          {r.answers.map((a) => (
            <div key={a.at + a.text.slice(0, 8)} className="na-set-note__answer">
              <div className="na-set-note__text">{a.text}</div>
              <div className="na-set-note__meta">NeuralAgent · {reportDate(a.at)}</div>
            </div>
          ))}
        </div>
      ))}
    </SettingsGroup>
  );
}
