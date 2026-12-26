// What the sections of Settings ask the computer. Asked as soon as Settings opens (`warmSettings`), so a section
// that is chosen a moment later stands there whole; the sections ask again while they show (lib/kept.ts).
import type { AuditEntry, DaemonClient, DiscordPreview, HostSystem, ModelInfo } from "@neuralagent/protocol";
import { WALLPAPERS, wallpaperTile } from "@neuralagent/ui";
import type { Platform, SystemStatus } from "../../lib/platform";
import type { Dictation, VoiceStatus } from "../../lib/voice";
import { keep } from "../../lib/kept";
import { loadChangelog } from "../../lib/updates";
import { BADGES, logo } from "./discord/pictures";

const DISCORD_PICTURES = [logo, ...Object.values(BADGES)];

export const KEPT = {
  status: "system.status",
  host: "host_system",
  models: "host_models",
  voice: "voice.status",
  dictations: "voice.history",
  discord: "discord_preview",
  audit: "audit_list",
} as const;

/** Permissions and start of the computer: the app asks the OS itself, a phone the computer's app. */
export const askStatus = (c: DaemonClient, p: Platform) => (p.system ? p.system.status() : c.req<SystemStatus>({ m: "host_ui", p: { op: "system.status" } }));
export const askHost = (c: DaemonClient) => (c.has("host_system") ? c.req<HostSystem>({ m: "host_system" }) : Promise.resolve(null));
export const askAudit = (c: DaemonClient) => c.req<AuditEntry[]>({ m: "audit_list", p: { limit: 100 } });
export const askDiscord = (c: DaemonClient) => c.req<DiscordPreview>({ m: "discord_preview", p: {} });

/** Pictures of the sections, read and decoded before one of them slides in; held, so they stay decoded. */
const pictures = new Map<string, HTMLImageElement>();
function warmPictures() {
  const mode = document.documentElement.dataset.appearance === "light" ? "light" : "dark";
  for (const src of [...WALLPAPERS.map((w) => wallpaperTile(w.id, mode)), ...DISCORD_PICTURES]) {
    if (!src || pictures.has(src)) continue;
    const img = new Image();
    img.src = src;
    pictures.set(src, img);
    void img.decode().catch(() => pictures.delete(src));
  }
}

/** Asks what the sections will show. Answers that do not come leave the section its own way to say so. */
export function warmSettings(client: DaemonClient, platform: Platform) {
  const ask = <T,>(key: string, answer: Promise<T> | undefined) => void answer?.then((v) => keep(client, key, v)).catch(() => {});
  const { remote, settings } = client.state ?? {};
  ask(KEPT.status, askStatus(client, platform));
  ask(KEPT.host, askHost(client));
  ask(KEPT.models, client.req<ModelInfo[]>({ m: "host_models" }));
  ask<VoiceStatus>(KEPT.voice, platform.voice?.status());
  ask<Dictation[]>(KEPT.dictations, platform.voice?.history?.());
  if (settings?.discord && settings.discord_presence !== "off") ask(KEPT.discord, askDiscord(client));
  if (remote && remote.status !== "signed_out") ask(KEPT.audit, askAudit(client));
  void loadChangelog();
  warmPictures();
}
