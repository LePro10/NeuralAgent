// Settings → Privacy and support (docs/notes/insights.md): the anonymous usage ping (on unless
// turned off), what it sends, and "Report a problem" one level down: the user writes what
// happened, chooses what to attach, reads the exact JSON and sends it. Neural's recent requests
// are attached only when the user turns that on. Both run on the computer (the daemon), also from
// a phone.
import type { Diagnostics, DiagnosticsSent } from "@neuralagent/protocol";
import { Banner, Button, LadybugIcon, SettingRow, SettingsGroup, TextArea, TextField, prefersReducedMotion } from "fluid-goo";
import { useEffect, useRef, useState } from "react";
import { isArchived } from "../../lib/archive";
import { canCall } from "../../lib/callState";
import { copyWithToast } from "../../lib/clipboard";
import { EMPTY, contactOk, useReportDraft, wholeReport } from "../../lib/reportDraft";
import { useClient, useDaemon, usePlatform } from "../../lib/store";
import { useTypeFirst } from "../../lib/typeFirst";
import { Actions, Block, Stack, SwitchRow, fail, useSettings } from "./kit";
import { useSettingsNav } from "./nav";
import { YourReports } from "./YourReports";

const SITE = "https://agent.neuralhub.dev";

export function PrivacyPanel() {
  const client = useClient();
  const platform = usePlatform();
  const nav = useSettingsNav();
  const { settings, set } = useSettings();
  const [shown, setShown] = useState<string | null>(null);
  if (!settings) return null;
  const showPing = () =>
    shown
      ? setShown(null)
      : void client
          .req<Diagnostics>({ m: "diagnostics_preview", p: { usage: true, include_logs: false, include_prompts: false } })
          .then((d) => setShown(d.report))
          .catch(fail);

  return (
    <Stack>
      <SettingsGroup
        title="Usage statistics"
        footer="Once a day: a random id, app version, system, language, country and how often features were used. Never prompts, file names, code or terminal output."
      >
        <SwitchRow
          anchor="stats"
          label="Share anonymous usage statistics"
          description="Helps decide what to improve"
          keywords={["telemetry", "analytics", "tracking", "privacy"]}
          checked={settings.usage_stats !== false}
          onChange={(usage_stats) => void set({ usage_stats })}
        />
        <SettingRow
          label="What is sent"
          control={
            <Button size="sm" variant="soft" onClick={showPing}>
              {shown ? "Hide" : "Show"}
            </Button>
          }
        />
        {shown && <Code text={shown} />}
        <SettingRow label="Privacy policy" onClick={() => platform.openExternal(`${SITE}/privacy`)} />
      </SettingsGroup>
      <SettingsGroup title="Support" >
        <SettingRow
          data-setting="report"
          icon={<LadybugIcon />}
          iconColor="red"
          label="Report a problem"
          description="You read the report before it is sent"
          keywords={["bug", "feedback", "support", "help", "diagnostics", "log"]}
          onClick={() => nav.push("report", "Report a problem", <ReportForm />)}
        />
      </SettingsGroup>
      <YourReports />
    </Stack>
  );
}

function Code({ text }: { text: string }) {
  return (
    <pre className="na-set-code" tabIndex={0}>
      {text}
    </pre>
  );
}

/** "Report a problem": write, choose what to attach, look at it, send. */
export function ReportForm() {
  const client = useClient();
  const account = useDaemon((c) => c.state?.remote.account);
  const draft = useReportDraft();
  const { summary, details, logs, prompts } = draft;
  const contact = draft.contact ?? account?.email ?? "";
  const write = useReportDraft.setState;
  const reachable = contactOk(contact);
  // (Come back to a draft, the reason stands beside its field at once.)
  const [left, setLeft] = useState(!!draft.contact);
  // Shelved (lib/archive.ts) or without a model nobody has talked to Neural.
  const neural = useDaemon((c) => !isArchived("neural") && canCall(c.state));
  const typeFirst = useTypeFirst();
  const report = useRef<HTMLDivElement>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [sent, setSent] = useState<{ id: string; contact: string } | null>(null);
  useEffect(() => {
    if (preview) report.current?.scrollIntoView({ block: "start", behavior: prefersReducedMotion() ? "auto" : "smooth" });
  }, [preview]);

  const look = () =>
    preview
      ? setPreview(null)
      : void client
          .req<Diagnostics>({ m: "diagnostics_preview", p: { include_logs: logs, include_prompts: neural && prompts, usage: false } })
          .then((d) => setPreview(d.report))
          .catch(fail);
  const send = async () => {
    setBusy(true);
    try {
      const r = await client.req<DiagnosticsSent>({
        m: "diagnostics_send",
        p: { summary, details, contact: contact.trim() || undefined, include_logs: logs, include_prompts: neural && prompts },
      });
      setSent({ id: r.id, contact: contact.trim() });
      write(EMPTY, true);
      setPreview(null);
      setFailed(false);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  if (sent)
    return (
      <Banner
        tone="success"
        title={`Report ${sent.id} sent`}
        actions={
          <>
            <Button size="sm" variant="soft" onClick={() => void copyWithToast(sent.id)}>
              Copy id
            </Button>
            <Button size="sm" variant="soft" onClick={() => setSent(null)}>
              New report
            </Button>
          </>
        }
      >
        {sent.contact ? `Thank you. We answer at ${sent.contact}.` : "Thank you. Quote this id if you write to us."}
      </Banner>
    );

  return (
    <Stack>
      <SettingsGroup>
        <Block>
          <TextField
            label="What went wrong?"
            value={summary}
            maxLength={200}
            placeholder="Agents do not start after the update"
            autoFocus={typeFirst}
            onChange={(e) => write({ summary: e.target.value })}
          />
          <TextArea
            label="Details (optional)"
            description="What you did, what you expected, what happened instead."
            minRows={4}
            value={details}
            maxLength={8000}
            onChange={(e) => write({ details: e.target.value })}
          />
          <TextField label="Email for an answer (optional)" type="email" value={contact} placeholder="you@example.com" error={left && !reachable ? "This is not an email address." : undefined} onBlur={() => setLeft(true)} onChange={(e) => write({ contact: e.target.value })} />
        </Block>
      </SettingsGroup>
      <SettingsGroup
        title="Attach"
        footer="Always attached: versions, system, settings without keys, installed agent CLIs and how many agents run. Tokens, keys and your name are removed from the log."
      >
        <SwitchRow label="The service log" description="Its last few hundred lines" checked={logs} onChange={(logs) => write({ logs })} />
        {neural && <SwitchRow label="My recent Neural requests" description="Your last 20 messages to Neural" checked={prompts} onChange={(prompts) => write({ prompts })} />}
      </SettingsGroup>
      <Actions>
        <Button variant="soft" onClick={look}>
          {preview ? "Hide the report" : "Look at the report"}
        </Button>
        <Button loading={busy} disabled={!summary.trim() || !reachable} onClick={() => void send()}>
          Send report
        </Button>
      </Actions>
      {failed && (
        <Banner tone="danger" title="The report was not sent">
          The NeuralAgent server did not answer. What you wrote is still here.
        </Banner>
      )}
      {preview && (
        <div ref={report}>
          <Code text={wholeReport({ summary, details, contact }, preview)} />
        </div>
      )}
    </Stack>
  );
}
