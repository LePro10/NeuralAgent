// Shared facts and links for the marketing pages. Only things the product really does
// (research-local/site-overhaul/site-audit.md, Part B). Section copy lives in the section files.
// Internal pages are linked in their canonical slash form (/download/, /changelog/ ...): the relay answers the bare form with a
// 307, which costs a round trip on every click. `links.test.ts` fails on the bare form.

export const SITE = "https://agent.neuralhub.dev";
export const MAIL = "agent@neuralhub.dev";
export const GITHUB = "https://github.com/LePro10/NeuralAgent";
export const INSTALL_CMD = "curl -fsSL https://agent.neuralhub.dev/install.sh | sh";

/** The 13 agent CLIs in catalog order (crates/na-daemon/src/catalog.rs). `id` is also the id of its mark (packages/ui/ui/lib/agentMarks.ts). */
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

export interface FooterColumn { title: string; links: { label: string; href: string }[] }

/** Header links. The start page is the name on the left, the download the button on the right. */
export const FRAME_NAV = [
  { label: "Live demo", href: "/demo/" },
  { label: "Features", href: "/features/" },
  { label: "Security", href: "/security/" },
  { label: "Changelog", href: "/changelog/" },
] as const;

/** Footer: lists without a heading each (the title is their name for screen readers). No shelved features (D98). */
export const FRAME_FOOTER: FooterColumn[] = [
  { title: "Get it", links: [{ label: "Download", href: "/download/" }, { label: "Live demo", href: "/demo/" }, { label: "Web remote", href: "/app/" }] },
  { title: "About it", links: [{ label: "Features", href: "/features/" }, { label: "Questions", href: "/features/#faq" }, { label: "Security", href: "/security/" }, { label: "Changelog", href: "/changelog/" }] },
  { title: "Open source", links: [{ label: "GitHub", href: GITHUB }, { label: "Licence", href: `${GITHUB}/blob/main/LICENSE` }, { label: "Contact", href: `mailto:${MAIL}` }] },
  { title: "Legal", links: [{ label: "Imprint", href: "/imprint/" }, { label: "Privacy", href: "/privacy/" }, { label: "Terms", href: "/terms/" }] },
];
