// Entry for the desktop listening pill (apps/desktop/src/hud.tsx): only what the pill needs, without
// the app's screens (it still shares the library's code and the app's styles).
export type { VoiceStatus } from "./lib/voice";
export { VoiceHud, type VoiceLevelSource } from "./components/VoiceHud";
export type { HudCallState } from "./lib/platform";
export { DesignRoot } from "@neuralagent/ui";
