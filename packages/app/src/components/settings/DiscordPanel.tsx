// Settings → Discord (D72): a privacy preset, what each part of the card shows, and a live preview
// of the card exactly as the daemon computes it (`discord_preview`). While no agent runs the daemon
// sends an example; the status under the card says what Discord shows right now.
import type { DiscordCard, DiscordOptions, DiscordPreview } from "@neuralagent/protocol";
import { Avatar, Badge, SettingsGroup } from "fluid-goo";
import { useEffect, useState } from "react";
import { currentOptions, customize, elapsed, partyText, PRESETS, STATS } from "../../lib/discord";
import { useClient, useDaemon } from "../../lib/store";
import { BrandMark } from "../BrandMark";
import { SelectRow, Stack, SwitchRow, useSettings } from "./kit";

/** How often the preview asks the daemon again (the numbers move, Discord gets them every 15 s). */
const POLL_MS = 3000;
const STAT_OPTIONS = STATS.map((s) => ({ value: s.value, label: s.label, description: s.example }));

export function DiscordPanel({ hostName }: { hostName: string | null }) {
  const { settings, set } = useSettings();
  if (!settings) return null;
  // Daemons before D72 know three presets and have no preview.
  const legacy = settings.discord === undefined;
  const level = settings.discord_presence;
  const opts = currentOptions(settings);
  const change = (patch: Partial<DiscordOptions>) => void set(customize(settings, patch));
  const presets = (legacy ? PRESETS.filter((p) => p.value === "off" || p.value === "general" || p.value === "detailed") : PRESETS).map((p) => ({
    value: p.value,
    label: p.label,
    description: p.detail,
  }));

  return (
    <Stack>
      <SettingsGroup footer="Shown on your Discord profile while the Discord app runs on this computer.">
        <SelectRow
          stack
          anchor="level"
          label="Show on my profile"
          keywords={["presence", "status", "rich presence"]}
          value={level}
          options={presets}
          onChange={(discord_presence) => void set({ discord_presence })}
        />
      </SettingsGroup>
      {!legacy && <Preview hostName={hostName} />}
      {!legacy && level !== "off" && (
        <>
          <SettingsGroup title="The card" footer="Changing a part switches to Custom. A part with nothing to say right now (no subagents, no tokens yet) is left out.">
            <SelectRow label="First line" value={opts.details} options={STAT_OPTIONS} onChange={(details) => change({ details })} />
            <SelectRow label="Second line" value={opts.state} options={STAT_OPTIONS} onChange={(state) => change({ state })} />
            <SelectRow label="Image tooltip" value={opts.hover} options={STAT_OPTIONS} onChange={(hover) => change({ hover })} />
          </SettingsGroup>
          <SettingsGroup footer="Discord shows buttons to others, not on your own profile. Project names are workspace names; off, the card says “a project”.">
            <SwitchRow label="Party size" description="“(2 of 5)”: agents working of running" checked={opts.party} onChange={(party) => change({ party })} />
            <SwitchRow label="Elapsed time" description="Since the first agent started" checked={opts.timer} onChange={(timer) => change({ timer })} />
            <SwitchRow label="Get NeuralAgent button" checked={opts.button} onChange={(button) => change({ button })} />
            <SwitchRow label="Project names" description="Private unless you turn this on" checked={opts.project_names} onChange={(project_names) => change({ project_names })} />
          </SettingsGroup>
        </>
      )}
    </Stack>
  );
}

/** The daemon's card for the saved settings, refreshed every few seconds while Settings shows it. */
function usePreview(): DiscordPreview | null | "unsupported" {
  const client = useClient();
  const settings = useDaemon((c) => c.state?.settings);
  const [p, setP] = useState<DiscordPreview | null | "unsupported">(null);
  const key = JSON.stringify([settings?.discord_presence, settings?.discord]);
  useEffect(() => {
    let live = true;
    const ask = () =>
      client
        .req<DiscordPreview>({ m: "discord_preview", p: {} })
        .then((r) => live && setP(r))
        .catch(() => live && setP("unsupported"));
    void ask();
    const t = window.setInterval(ask, POLL_MS);
    return () => {
      live = false;
      window.clearInterval(t);
    };
  }, [client, key]);
  return p;
}

/** Ticks once a second while the card has a timer. */
function useNow(on: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!on) return;
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [on]);
  return now;
}

function Preview({ hostName }: { hostName: string | null }) {
  const p = usePreview();
  const card = p && p !== "unsupported" ? p.card : undefined;
  const now = useNow(card?.start !== undefined);
  if (p === "unsupported") return null;
  const where = hostName ?? "this computer";
  const same = !!card && !!p?.shown && JSON.stringify(card) === JSON.stringify(p.shown);
  const status: { tone: "success" | "warning" | "neutral"; text: string } = !p
    ? { tone: "neutral", text: "Loading…" }
    : !card
      ? { tone: "neutral", text: "Discord shows nothing." }
      : !p.connected
        ? { tone: "neutral", text: `Discord is not open on ${where}. The card appears once it is.` }
        : p.sample
          ? { tone: "neutral", text: "No agent runs right now, so Discord shows nothing. This is how it looks while agents work." }
          : same
            ? { tone: "success", text: "Live on Discord" }
            : { tone: "warning", text: p.next_in_ms ? `On Discord in ${Math.ceil(p.next_in_ms / 1000)} s (one update every 15 s)` : "Sending to Discord…" };
  return (
    <SettingsGroup
      title="Preview"
      footer={
        <span className="na-set-discord__status" aria-live="polite">
          <Badge tone={status.tone} dot>
            {status.tone === "success" ? "Live" : status.tone === "warning" ? "Soon" : p?.sample ? "Example" : "Not shown"}
          </Badge>
          {status.tone !== "success" && <span>{status.text}</span>}
        </span>
      }
    >
      <ProfileCard card={card ?? null} now={now} />
    </SettingsGroup>
  );
}

/** The activity block of a Discord profile, as others see it. */
function ProfileCard({ card, now }: { card: DiscordCard | null; now: number }) {
  return (
    <figure aria-label="Preview of your Discord profile" className="na-set-discord">
      <div className="na-set-discord__who">
        <Avatar name="You" size="sm" />
        <span>You</span>
      </div>
      {card ? (
        <div className="na-set-discord__card">
          <div className="na-set-discord__kicker">Playing</div>
          <div className="na-set-discord__row">
            <span className="na-set-discord__art" title={card.large_text}>
              <BrandMark size={30} />
              <span className="na-set-discord__dot" data-state={card.badge} title={card.small_text} />
            </span>
            <div className="na-set-discord__text">
              <div className="na-set-discord__name">NeuralAgent</div>
              <div>{card.details}</div>
              {card.state && (
                <div>
                  {card.state} {partyText(card.party)}
                </div>
              )}
              {card.start !== undefined && <div className="na-set-discord__time">{elapsed(card.start, now)}</div>}
            </div>
          </div>
          {card.buttons.map((b) => (
            <div key={b} className="na-set-discord__button">
              {b}
            </div>
          ))}
          <dl className="na-set-discord__meta">
            <dt>Image tooltip</dt>
            <dd>{card.large_text}</dd>
            <dt>Badge</dt>
            <dd>{card.small_text}</dd>
          </dl>
        </div>
      ) : (
        <div className="na-set-discord__card na-set-discord__card--empty">No activity shown</div>
      )}
    </figure>
  );
}
