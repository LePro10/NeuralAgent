// Settings → Discord (D72): a privacy preset, what each part of the card shows, and a live preview
// of the card exactly as the daemon computes it (`discord_preview`). While no agent runs the daemon
// sends an example; the status under the card says what Discord shows right now.
//
// The preview is Discord's own activity card, in Discord's look: "Playing", the app's picture with
// the status badge on its corner, the name, the two lines, the green elapsed time. It shows what
// `discord.rs` sends (details, state with the party size, the timer, the two hover texts as
// tooltips and under the card, the button). The pictures are copies of the ones Discord loads from
// the website (`apps/web/public/discord`), so the preview needs no network.
import type { DiscordCard, DiscordOptions, DiscordPreview } from "@neuralagent/protocol";
import { Badge, EllipsisIcon, SegmentedControl, SettingsGroup } from "fluid-goo";
import { useEffect, useState } from "react";
import { currentOptions, customize, elapsed, partyText, PRESETS, STATS } from "../../lib/discord";
import { useKept } from "../../lib/kept";
import { useClient, useDaemon } from "../../lib/store";
import badgeIdle from "./discord/badge-idle.png";
import badgeWaiting from "./discord/badge-waiting.png";
import badgeWorking from "./discord/badge-working.png";
import logo from "./discord/logo.png";
import { SelectRow, Stack, SwitchRow, useSettings } from "./kit";
import { KEPT, askDiscord } from "./warm";

/** The small image per badge, as `discord.rs` names them (`small-<badge>.png`). */
const BADGES: Record<string, string> = { idle: badgeIdle, waiting: badgeWaiting, working: badgeWorking };

type Size = "popout" | "profile";
const SIZES: { value: Size; label: string }[] = [
  { value: "popout", label: "Profile card" },
  { value: "profile", label: "Full profile" },
];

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
      <SettingsGroup footer={`Shown on your Discord profile while the Discord app runs on ${hostName ?? "this computer"}.`}>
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
      {!legacy && level !== "off" && <Preview hostName={hostName} />}
      {!legacy && level !== "off" && (
        <>
          <SettingsGroup title="The card" footer="A part with nothing to say right now is left out.">
            <SelectRow label="First line" value={opts.details} options={STAT_OPTIONS} onChange={(details) => change({ details })} />
            <SelectRow label="Second line" value={opts.state} options={STAT_OPTIONS} onChange={(state) => change({ state })} />
            <SelectRow label="Image tooltip" value={opts.hover} options={STAT_OPTIONS} onChange={(hover) => change({ hover })} />
          </SettingsGroup>
          <SettingsGroup footer="Discord shows the button to others, not to you.">
            <SwitchRow label="Party size" description="How many of your agents work, as “2 of 5”" checked={opts.party} onChange={(party) => change({ party })} />
            <SwitchRow label="Elapsed time" description="Since the first agent started" checked={opts.timer} onChange={(timer) => change({ timer })} />
            <SwitchRow label="Get NeuralAgent button" checked={opts.button} onChange={(button) => change({ button })} />
            <SwitchRow label="Project names" description={opts.project_names ? "The card names your workspaces" : "The card says “a project”"} checked={opts.project_names} onChange={(project_names) => change({ project_names })} />
          </SettingsGroup>
        </>
      )}
    </Stack>
  );
}

/** The daemon's card for the saved settings, refreshed every few seconds while Settings shows it. */
function usePreview(): { p: DiscordPreview | null; unsupported: boolean } {
  const client = useClient();
  const settings = useDaemon((c) => c.state?.settings);
  const [p, setP] = useKept<DiscordPreview>(client, KEPT.discord);
  const [unsupported, setUnsupported] = useState(false);
  const key = JSON.stringify([settings?.discord_presence, settings?.discord]);
  useEffect(() => {
    let live = true;
    const ask = () =>
      askDiscord(client)
        .then((r) => live && setP(r))
        .catch(() => live && setUnsupported(true));
    void ask();
    const t = window.setInterval(ask, POLL_MS);
    return () => {
      live = false;
      window.clearInterval(t);
    };
  }, [client, key, setP]);
  return { p, unsupported };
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
  const { p, unsupported } = usePreview();
  const [size, setSize] = useState<Size>("popout");
  const card = p?.card;
  const now = useNow(card?.start !== undefined);
  if (unsupported) return null;
  const where = hostName ?? "this computer";
  const same = !!card && !!p?.shown && JSON.stringify(card) === JSON.stringify(p.shown);
  const status: { tone: "success" | "warning" | "neutral"; text: string } = !p
    ? { tone: "neutral", text: "Loading…" }
    : !card
      ? { tone: "neutral", text: "Discord shows nothing." }
      : !p.connected
        ? { tone: "neutral", text: `Discord is not open on ${where}.` }
        : p.sample
          ? { tone: "neutral", text: "No agent runs right now, so Discord shows nothing." }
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
      <figure aria-label="Preview of your Discord activity" className="na-set-discord" data-size={size}>
        {/* Above the card it resizes, so it stays under the pointer. */}
        <SegmentedControl<Size> size="sm" aria-label="Card size" options={SIZES} value={size} onValueChange={setSize} />
        <div className="na-set-discord__stage">
          {size === "profile" && <p className="na-set-discord__heading">Current activity</p>}
          {/* Its place is kept until the first answer. */}
          {p ? <ActivityCard card={card ?? null} now={now} /> : <div className="na-set-discord__card na-set-discord__card--wait" />}
        </div>
        {card && (
          <figcaption className="na-set-discord__foot">
            <span className="na-set-discord__hover">{`Under the pointer: “${card.large_text}” and “${card.small_text}”.`}</span>
          </figcaption>
        )}
      </figure>
    </SettingsGroup>
  );
}

/** Discord's activity card as others see it on your profile. */
function ActivityCard({ card, now }: { card: DiscordCard | null; now: number }) {
  if (!card) return <div className="na-set-discord__card na-set-discord__card--empty">No activity shown</div>;
  return (
    <div className="na-set-discord__card">
      <div className="na-set-discord__head">
        <span>Playing</span>
        <EllipsisIcon className="na-set-discord__more" size={18} aria-hidden />
      </div>
      <div className="na-set-discord__row">
        <span className="na-set-discord__art" title={card.large_text}>
          <img src={logo} alt="" />
          <img className="na-set-discord__badge" src={BADGES[card.badge] ?? badgeIdle} alt="" title={card.small_text} />
        </span>
        <div className="na-set-discord__text">
          <div className="na-set-discord__name">NeuralAgent</div>
          <div>{card.details}</div>
          {card.state && <div>{[card.state, partyText(card.party)].filter(Boolean).join(" ")}</div>}
          {card.start !== undefined && (
            <div className="na-set-discord__time">
              <Gamepad />
              {elapsed(card.start, now)}
            </div>
          )}
        </div>
      </div>
      {card.buttons.map((b) => (
        <div key={b} className="na-set-discord__button">
          {b}
        </div>
      ))}
    </div>
  );
}

/** Discord's controller glyph in front of the elapsed time. */
function Gamepad() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
      <path
        fillRule="evenodd"
        d="M7.6 5.5h8.8a5.6 5.6 0 0 1 5.47 4.4l1.06 4.8a3.3 3.3 0 0 1-5.56 3l-2.07-2.2H8.7l-2.07 2.2a3.3 3.3 0 0 1-5.56-3l1.06-4.8A5.6 5.6 0 0 1 7.6 5.5ZM7 8.5a.8.8 0 0 0-.8.8v1.4H4.8a.8.8 0 0 0 0 1.6h1.4v1.4a.8.8 0 0 0 1.6 0v-1.4h1.4a.8.8 0 0 0 0-1.6H7.8V9.3A.8.8 0 0 0 7 8.5Zm9.6.3a1.1 1.1 0 1 0 0 2.2 1.1 1.1 0 0 0 0-2.2Zm-2.3 2.6a1.1 1.1 0 1 0 0 2.2 1.1 1.1 0 0 0 0-2.2Z"
      />
    </svg>
  );
}
