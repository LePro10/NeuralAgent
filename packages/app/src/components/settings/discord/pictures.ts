// The pictures of Discord's card, as the Discord application has them.
import badgeIdle from "./badge-idle.png";
import badgeWaiting from "./badge-waiting.png";
import badgeWorking from "./badge-working.png";
import logo from "./logo.png";

export { logo };
/** The small image per badge, as `discord.rs` names them (`small-<badge>.png`). */
export const BADGES: Record<string, string> = { idle: badgeIdle, waiting: badgeWaiting, working: badgeWorking };
