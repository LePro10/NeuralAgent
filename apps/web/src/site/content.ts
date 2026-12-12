// Shared facts and links for the marketing pages. Only things the product really does
// (research-local/site-overhaul/site-audit.md, Part B). Section copy lives in the section files.
// Internal pages are linked in their canonical slash form (/download/, /changelog/ ...): the relay answers the bare form with a
// 307, which costs a round trip on every click. `links.test.ts` fails on the bare form.

export const SITE = "https://agent.neuralhub.dev";
export const MAIL = "agent@neuralhub.dev";
export const GITHUB = "https://github.com/LePro10/NeuralAgent";
export const INSTALL_CMD = "curl -fsSL https://agent.neuralhub.dev/install.sh | sh";

/** The 13 agent CLIs in catalog order (crates/na-daemon/src/catalog.rs). `id` is the AgentGlyph engine id. */
export const AGENTS = [
  { id: "claude", name: "Claude Code", cmd: "claude" },
  { id: "codex", name: "Codex", cmd: "codex" },
  { id: "gemini", name: "Gemini CLI", cmd: "gemini" },
  { id: "antigravity", name: "Antigravity CLI", cmd: "agy" },
  { id: "cursor", name: "Cursor Agent", cmd: "agent" },
  { id: "copilot", name: "Copilot CLI", cmd: "copilot" },
  { id: "opencode", name: "OpenCode", cmd: "opencode" },
  { id: "grok", name: "Grok Build", cmd: "grok" },
  { id: "amp", name: "Amp", cmd: "amp" },
  { id: "droid", name: "Droid", cmd: "droid" },
  { id: "kimi", name: "Kimi Code", cmd: "kimi" },
  { id: "qwen", name: "Qwen Code", cmd: "qwen" },
  { id: "aider", name: "Aider", cmd: "aider" },
] as const;

export interface FooterColumn { title: string; links: { label: string; href: string; external?: boolean }[] }
// ── The new frame (site/frame/SiteFrame.tsx) ──────────────────────────────────────────────────────────────────
// Header links and footer columns of the Fluid Goo site. No shelved features (Neural, Autopilot, History; D98).

/** Header links; `match` is the path prefix that marks the page as current. */
export const FRAME_NAV = [
  { label: "Overview", href: "/", match: "/" },
  { label: "Features", href: "/features/", match: "/features/" },
  { label: "Security", href: "/security/", match: "/security/" },
  { label: "Changelog", href: "/changelog/", match: "/changelog/" },
] as const;

/** Footer link columns. Hash links point at the landing page (`/#faq`) so they work from every page. */
export const FRAME_FOOTER: FooterColumn[] = [
  {
    title: "Product",
    links: [
      { label: "Overview", href: "/" },
      { label: "Features", href: "/features/" },
      { label: "Live demo", href: "/demo/" },
      { label: "Security", href: "/security/" },
      { label: "FAQ", href: "/#faq" },
    ],
  },
  {
    title: "Get it",
    links: [
      { label: "Download", href: "/download/" },
      { label: "Web remote", href: "/app/" },
      { label: "Changelog", href: "/changelog/" },
    ],
  },
  {
    title: "Open source",
    links: [
      { label: "GitHub", href: GITHUB, external: true },
      { label: "AGPL-3.0 licence", href: `${GITHUB}/blob/main/LICENSE`, external: true },
      { label: "Contact", href: `mailto:${MAIL}` },
    ],
  },
  {
    title: "Legal",
    links: [
      { label: "Imprint", href: "/imprint/" },
      { label: "Privacy", href: "/privacy/" },
      { label: "Terms", href: "/terms/" },
    ],
  },
];

/** Platforms line of the footer. */
export const FRAME_PLATFORMS = "macOS, Windows, Linux, Android and web remote";
