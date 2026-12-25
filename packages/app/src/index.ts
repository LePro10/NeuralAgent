// First: what the library animates from here on is freed when it is over.
import "./lib/freeAnimations";
export { App } from "./App";
// The root every entry wraps the app in: Fluid Goo's provider in the fluid design (D94).
export { DesignRoot } from "@neuralagent/ui";
export { DaemonProvider, useClient, useDaemon, usePlatform, useUi } from "./lib/store";
export type { ChangelogEntry, HudCallState, Platform, PushState, ServiceSwitch, ServiceSwitchApi, SystemApi, SystemAutostart, SystemPermission, SystemStatus, UpdateApi, UpdateInfo, WebUpdateApi } from "./lib/platform";
export type { NotifyScope } from "./lib/notifyScope";
export type { Dictation, DuckApp, VoiceApi, VoiceConfig, VoiceStatus } from "./lib/voice";
export { VoiceHud, type VoiceLevelSource } from "./components/VoiceHud";
export { HostUpdateWatcher } from "./components/HostWatcher";
export { bindCallAudio } from "./lib/callaudio";
export type { CallAudioApi, CallRoute } from "./lib/callaudio";
export { storedZoom } from "./lib/zoom";
export { launch, useLaunch, GRACE_MS } from "./lib/launch";
export { LaunchNote } from "./components/LaunchScreen";
export { updateNotice } from "./lib/updateNotice";
export { canGoBackInPage } from "./lib/phoneRoute";
