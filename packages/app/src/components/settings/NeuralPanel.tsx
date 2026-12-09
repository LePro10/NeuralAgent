// Settings → Neural: which model Neural, the orchestrator, runs on. Bring your own key: it goes
// to the computer's keychain through the daemon and never comes back.
import type { LlmCheck, LlmProvider, LlmSettings } from "@neuralagent/protocol";
import { toast } from "@neuralagent/ui";
import { Badge, Button, SecretField, SettingRow, SettingsGroup, Skeleton, TextField } from "fluid-goo";
import { useState } from "react";
import { useClient, useDaemon } from "../../lib/store";
import { Actions, Block, SelectRow, Stack, fail, useSettings } from "./kit";

export const PROVIDERS: { value: LlmProvider; label: string; description: string; url: string; models: [string, string] }[] = [
  { value: "neuralhub", label: "NeuralHub", description: "One key for many models", url: "https://api.neuralhub.dev/v1", models: ["claude/claude-sonnet-5-5", "claude/claude-haiku-5-5"] },
  { value: "anthropic", label: "Anthropic", description: "Claude models", url: "https://api.anthropic.com/v1", models: ["claude-sonnet-5-5", "claude-haiku-5-5"] },
  { value: "openai", label: "OpenAI", description: "Or any OpenAI-compatible server", url: "https://api.openai.com/v1", models: ["", ""] },
  { value: "ollama", label: "Ollama", description: "Local models, no key", url: "http://127.0.0.1:11434/v1", models: ["", ""] },
];

export function NeuralPanel({ hostName }: { hostName: string | null }) {
  const client = useClient();
  const { settings } = useSettings();
  const keys = useDaemon((c) => c.state?.orchestrator.keys);
  const [key, setKey] = useState("");
  const [testing, setTesting] = useState(false);
  if (!settings || !keys)
    return (
      <SettingsGroup title="Model">
        <div className="na-set-block">
          <Skeleton lines={3} label="Loading" />
        </div>
      </SettingsGroup>
    );
  const llm = settings.llm;
  const provider = PROVIDERS.find((p) => p.value === llm.provider) ?? PROVIDERS[0]!;
  const hasKey = keys.includes(llm.provider);
  const where = hostName ?? "this computer";
  const set = (patch: Partial<LlmSettings>) => client.req({ m: "settings_set", p: { settings: { ...settings, llm: { ...llm, ...patch } } } }).catch(fail);
  const switchTo = (p: LlmProvider) => {
    const next = PROVIDERS.find((x) => x.value === p)!;
    // Model names differ per provider; keep custom ones only when staying.
    void set({ provider: p, base_url: "", model: next.models[0], call_model: next.models[1] });
    setKey("");
  };
  const saveKey = (value: string | null) =>
    client.req({ m: "llm_key_set", p: value ? { provider: llm.provider, key: value } : { provider: llm.provider } }).then(() => {
      setKey("");
      toast(value ? "Key saved" : "Key removed");
    }, fail);
  const test = async () => {
    setTesting(true);
    try {
      const r = (await client.req({ m: "llm_test" })) as LlmCheck;
      if (r.ok) toast(`${r.model} answered in ${r.ms} ms`, { tone: "success" });
      else toast(r.error ?? "No answer", { tone: "danger" });
    } catch (e) {
      fail(e);
    } finally {
      setTesting(false);
    }
  };
  const text = (k: "base_url" | "model" | "call_model", label: string, placeholder: string, description?: string) => (
    <TextField
      key={`${llm.provider}-${k}`}
      label={label}
      description={description}
      defaultValue={llm[k]}
      placeholder={placeholder}
      spellCheck={false}
      autoCapitalize="off"
      onBlur={(e) => e.currentTarget.value.trim() !== llm[k] && void set({ [k]: e.currentTarget.value.trim() })}
      onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
    />
  );
  return (
    <Stack>
      <SettingsGroup title="Model" footer={`Neural, the orchestrator, runs on your own model${hostName ? ` on ${hostName}` : ""}.`}>
        <SelectRow anchor="provider" label="Provider" keywords={["neuralhub", "anthropic", "openai", "ollama"]} value={llm.provider} options={PROVIDERS} onChange={switchTo} />
        <SettingRow
          data-setting="test"
          label="Connection"
          description="Sends one short request to the model"
          keywords={["test", "check"]}
          control={
            <Button size="sm" variant="soft" loading={testing} onClick={() => void test()}>
              Test
            </Button>
          }
        />
      </SettingsGroup>

      {llm.provider !== "ollama" && (
        <SettingsGroup data-setting="key" title="API key" footer={`Keys stay on ${where}, in the system keychain, and are never sent back.`}>
          <SettingRow label={`${provider.label} key`} control={hasKey ? <Badge tone="success" dot>Saved</Badge> : <Badge tone="warning">Not set</Badge>} />
          <Block>
            <SecretField
              aria-label={`${provider.label} API key`}
              value={key}
              onValueChange={setKey}
              placeholder={hasKey ? "Paste a new key to replace it" : `Paste your ${provider.label} API key`}
              copyable={false}
              autoComplete="off"
              spellCheck={false}
            />
            <Actions>
              <Button size="sm" disabled={!key.trim()} onClick={() => void saveKey(key.trim())}>
                Save key
              </Button>
              {hasKey && (
                <Button size="sm" variant="soft" onClick={() => void saveKey(null)}>
                  Remove
                </Button>
              )}
            </Actions>
          </Block>
        </SettingsGroup>
      )}

      <SettingsGroup data-setting="models" title="Models" footer="Leave a field empty to use the provider's default.">
        <Block>
          {text("model", "Chat model", provider.models[0] || "Model name")}
          {text("call_model", "Call model", "Same as chat", "Used in calls, where a fast answer matters most.")}
          {text("base_url", "Address", provider.url)}
        </Block>
      </SettingsGroup>
    </Stack>
  );
}
