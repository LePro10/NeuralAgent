// Settings → Voice → Recent dictations (D85): the last dictations of the computer, so a text is
// never lost when the app it was typed into drops it. Copy one, delete one, or clear all.
import { toast } from "@neuralagent/ui";
import { Button, CopyIcon, EmptyState, MicIcon, SettingsGroup, Skeleton, TrashIcon } from "fluid-goo";
import { useEffect, useState } from "react";
import { copyWithToast } from "../../lib/clipboard";
import { dictationTime, wordCount } from "../../lib/dictations";
import { useHostVoice } from "../../lib/host";
import { useClient, usePlatform } from "../../lib/store";
import type { Dictation, VoiceApi, VoiceStatus } from "../../lib/voice";
import { Actions, Controls, Stack, useConfirm } from "./kit";

/** The voice engine's state, live. */
export function useVoiceStatus(api: VoiceApi | null | undefined): VoiceStatus | null {
  const [status, setStatus] = useState<VoiceStatus | null>(null);
  useEffect(() => {
    if (!api) return setStatus(null);
    api.status().then(setStatus, () => {});
    return api.onStatus(setStatus);
  }, [api]);
  return status;
}

export function DictationHistory() {
  const client = useClient();
  const platform = usePlatform();
  const { api } = useHostVoice(client, platform.voice);
  const status = useVoiceStatus(api);
  const [list, setList] = useState<Dictation[] | null>(null);
  const [confirm, confirming] = useConfirm();
  const idle = status?.activity === "idle";
  const latest = status?.last_text;

  useEffect(() => {
    if (!api?.history || !idle) return;
    let live = true;
    api.history().then(
      (l) => live && setList(l),
      () => live && setList([]),
    );
    return () => {
      live = false;
    };
  }, [api, idle, latest]);

  if (!api?.history) return <EmptyState icon={<MicIcon />} size="sm" title="Not available" description="Open NeuralAgent on the computer to see its dictations." />;
  if (!list)
    return (
      <SettingsGroup>
        <div className="na-set-block">
          <Skeleton lines={4} label="Loading dictations" />
        </div>
      </SettingsGroup>
    );
  if (list.length === 0) return <EmptyState icon={<MicIcon />} size="sm" title="Nothing yet" description="Your last 50 dictations are kept here, only on this computer." />;

  const remove = async (id: string) => {
    try {
      await api.deleteDictation?.(id);
      setList((l) => l?.filter((d) => d.id !== id) ?? l);
    } catch (e) {
      toast(`Could not delete: ${String(e)}`, { tone: "danger" });
    }
  };
  const clear = () =>
    confirm({
      title: "Clear all dictations?",
      message: "They are deleted from this computer and cannot be brought back.",
      label: "Clear all",
      run: async () => {
        await api.clearHistory?.();
        setList([]);
      },
    });

  return (
    <Stack>
      <SettingsGroup>
        {list.map((d) => (
          <DictationItem key={d.id} d={d} onCopy={() => void copyWithToast(d.text, platform)} onDelete={() => void remove(d.id)} />
        ))}
      </SettingsGroup>
      <Actions>
        <Button variant="danger" onClick={clear}>
          Clear all
        </Button>
      </Actions>
      {confirming}
    </Stack>
  );
}

function DictationItem({ d, onCopy, onDelete }: { d: Dictation; onCopy: () => void; onDelete: () => void }) {
  const [full, setFull] = useState(false);
  const long = d.text.length > 240;
  const words = wordCount(d.text);
  return (
    <div className="na-set-note">
      <div className="na-set-note__head">
        <span className="na-set-note__meta">
          {dictationTime(d.at)} · {words} {words === 1 ? "word" : "words"}
        </span>
        <Controls>
          <Button size="sm" variant="ghost" aria-label="Copy dictation" leadingIcon={<CopyIcon />} onClick={onCopy} />
          <Button size="sm" variant="ghost" aria-label="Delete dictation" leadingIcon={<TrashIcon />} onClick={onDelete} />
        </Controls>
      </div>
      <p className={full ? "na-set-note__text" : "na-set-note__text na-set-note__text--clamp"}>{d.text}</p>
      {long && (
        <Button size="sm" variant="plain" onClick={() => setFull(!full)}>
          {full ? "Show less" : "Show all"}
        </Button>
      )}
    </div>
  );
}
