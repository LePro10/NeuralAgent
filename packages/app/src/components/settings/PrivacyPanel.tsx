// Settings → Privacy and support (docs/notes/insights.md): the anonymous usage ping (on unless
// turned off), what it sends, and "Report a problem" one level down: the user writes what
// happened, chooses what to attach, reads the exact JSON and sends it. Neural's recent requests
// are attached only when the user turns that on. Both run on the computer (the daemon), also from
// a phone.
import type { Diagnostics, DiagnosticsSent } from "@neuralagent/protocol";
import { Banner, Button, LadybugIcon, SettingRow, SettingsGroup, TextArea, TextField } from "fluid-goo";
import { useState } from "react";
import { isArchived } from "../../lib/archive";
import { copyWithToast } from "../../lib/clipboard";
import { useClient, useDaemon, usePlatform } from "../../lib/store";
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
        footer="Once a day: a random install id (not your account), the app version, operating system, language and country, and how often features were used (for example “4 agents started”). Never prompts, file names, code or terminal output."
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
      <SettingsGroup title="Support" footer="Without an account nothing leaves this computer except the usage ping above and update checks.">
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
  const [summary, setSummary] = useState("");
  const [details, setDetails] = useState("");
  const [contact, setContact] = useState(account?.email ?? "");
  const [logs, setLogs] = useState(true);
  const [prompts, setPrompts] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState<string | null>(null);

  const look = () =>
    preview
      ? setPreview(null)
      : void client
          .req<Diagnostics>({ m: "diagnostics_preview", p: { include_logs: logs, include_prompts: prompts, usage: false } })
          .then((d) => setPreview(d.report))
          .catch(fail);
  const send = async () => {
    setBusy(true);
    try {
      const r = await client.req<DiagnosticsSent>({
        m: "diagnostics_send",
        p: { summary, details, contact: contact.trim() || undefined, include_logs: logs, include_prompts: prompts },
      });
      setSent(r.id);
      setSummary("");
      setDetails("");
      setPreview(null);
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  };

  if (sent)
    return (
      <Banner
        tone="success"
        title={`Report ${sent} sent`}
        actions={
          <>
            <Button size="sm" variant="soft" onClick={() => void copyWithToast(sent)}>
              Copy id
            </Button>
            <Button size="sm" variant="soft" onClick={() => setSent(null)}>
              New report
            </Button>
          </>
        }
      >
        Thanks. Quote this id if you write to us. We answer at the address you gave.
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
            onChange={(e) => setSummary(e.target.value)}
          />
          <TextArea
            label="Details (optional)"
            description="What you did, what you expected, what happened instead."
            minRows={4}
            value={details}
            maxLength={8000}
            onChange={(e) => setDetails(e.target.value)}
          />
          <TextField label="Email for an answer (optional)" type="email" value={contact} placeholder="you@example.com" onChange={(e) => setContact(e.target.value)} />
        </Block>
      </SettingsGroup>
      <SettingsGroup
        title="Attach"
        footer="Always attached: app and service version, operating system, settings without keys, which agent CLIs are installed, how many agents run and their states. Tokens, keys and your home folder name are removed from the log first."
      >
        <SwitchRow label="The service log" description="The last few hundred lines, cleaned" checked={logs} onChange={setLogs} />
        {!isArchived("neural") && <SwitchRow label="My recent Neural requests" description="Your last 20 messages to Neural, as typed or spoken" checked={prompts} onChange={setPrompts} />}
      </SettingsGroup>
      <Actions>
        <Button variant="soft" onClick={look}>
          {preview ? "Hide the report" : "Look at the report"}
        </Button>
        <Button loading={busy} disabled={!summary.trim()} onClick={() => void send()}>
          Send report
        </Button>
      </Actions>
      {preview && <Code text={preview} />}
    </Stack>
  );
}
