/**
 * SiteFrame: the one frame every page of the NeuralAgent website stands in (Fluid Goo).
 *
 * ── Contract ─────────────────────────────────────────────────────────────────────────────────────────────────
 * Entry (e.g. `src/download.tsx`), and nothing else in it that touches CSS or the document:
 *
 *   import "./site/frame/boot";                    // FIRST import: CSS order, theme, visit counting
 *   import { createRoot } from "react-dom/client";
 *   import { SiteFrame } from "./site/frame/SiteFrame";
 *   createRoot(document.getElementById("root")!).render(<SiteFrame><MyPage /></SiteFrame>);
 *
 * Entry HTML (`<page>/index.html`): `<div id="root">`, `<meta name="color-scheme" content="light dark">` and, as the
 * first script in <head>, `THEME_SNIPPET` below verbatim (it sets `data-fg-theme` from `fg-theme`/the system scheme
 * before the first paint, so there is no flash of the wrong theme). The theme-color metas are handled by the kit.
 *
 * Props
 *   children   the page. It is placed between the header and the footer, inside `SitePage` (id="top"), so every kit
 *              piece (`SiteSection`, `ScrollZoom`, `ProductShot`, …) works; size by `@container fg-site (…)`.
 *   current    path that marks the header link of this page ("/features/"). Default: `location.pathname`.
 *   maxWidth   widest content line in px (kit default 1180).
 *   className  extra class on the `SitePage` root.
 *
 * What the frame gives you: the system-blue accent (`var(--fg-accent)` / `--fg-system-blue`, the app's accent) on the
 * whole page, `SiteHeader variant="bar"`: a glass bar over the page, every link always there (mark + NeuralAgent, Overview · Features · Security · Changelog with the
 * current one marked, a "Download" pill), the footer (columns from `site/content.ts` FRAME_FOOTER, meta = real version
 * from the release manifest · platforms · AGPL-3.0, `SiteAppearance`), `#hash` gliding under the header (including the
 * hash in the URL on load), cookieless visit counting.
 *
 * What a page must NOT do
 *   - import `site/base.css`, `site/foundation.css`, `site/pages/pages.css`, `site/pages/boot`, `site/ui/index` or `src/styles.css`
 *     (the old foundation); import only `site/ui/release` (the `useRelease` hook) and `site/ui/hit` from the old tree.
 *   - render its own header, footer, theme switch, `FluidApp` or `SitePage`, or set `html`/`body` styles or `scroll-padding`.
 *   - hard-code colours (raw hex); use `--fg-*` tokens, or `light-dark()` pairs handed to kit props.
 *   - mention shelved features (Neural, History; D98).
 * Page CSS: import it from the page component, after the frame (boot) has loaded; prefix classes with the page's own
 * name (`nf-`, `ft-`, …) and never restyle `.fg-*` or `.na-frame-*` classes.
 */
import { useEffect, type ReactNode } from "react";
import { ButtonLink, FluidApp, SiteAppearance, SiteFooter, SiteHeader, SitePage } from "fluid-goo";
import { FRAME_FOOTER, FRAME_NAV, FRAME_PLATFORMS, GITHUB } from "../content";
import { useRelease } from "../ui/release";
import { FrameMark, MenuMark } from "./Mark";

/** The app's accent: Fluid Goo system blue. Same value the app's own DesignRoot hands to FluidApp. */
export const FRAME_ACCENT = "var(--fg-system-blue)";

/**
 * First script in the <head> of every entry HTML. No-flash theme: stored choice (`fg-theme`, the kit's key) or system.
 */
export const THEME_SNIPPET =
  '<script>try{var t=localStorage.getItem("fg-theme"),d=t==="dark"||(t!=="light"&&matchMedia("(prefers-color-scheme: dark)").matches),h=document.documentElement;h.dataset.fgTheme=d?"dark":"light";h.style.colorScheme=d?"dark":"light"}catch(e){}</script>';

export interface SiteFrameProps {
  children: ReactNode;
  /** Path of the current page ("/features/"). @default location.pathname */
  current?: string;
  maxWidth?: number;
  className?: string;
}

const bare = (p: string) => (p.replace(/\/(index\.html)?$/, "") || "/");

/** A load with `#id` in the URL: the browser tries before React has mounted, so glide there once the page is in. */
function useInitialHash() {
  useEffect(() => {
    const id = decodeURIComponent(location.hash.slice(1));
    if (!id) return;
    const go = () => document.getElementById(id)?.scrollIntoView({ block: "start", behavior: "auto" });
    const raf = requestAnimationFrame(go);
    const late = window.setTimeout(go, 350); // fonts, images, iframes
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(late);
    };
  }, []);
}

export function SiteFrame({ children, current, maxWidth, className }: SiteFrameProps) {
  const { latest } = useRelease();
  useInitialHash();
  const here = bare(current ?? location.pathname);
  const meta = [latest ? `Version ${latest.version}` : null, FRAME_PLATFORMS, "AGPL-3.0"].filter(Boolean).join(" · ");

  return (
    <FluidApp accent={FRAME_ACCENT} toaster={false}>
      <SitePage className={className} accent={FRAME_ACCENT} maxWidth={maxWidth}>
        <SiteHeader
          variant="bar"
          spy={false}
          brand="NeuralAgent"
          logo={<FrameMark />}
          brandHref="/"
          links={FRAME_NAV.map((l) => ({ label: l.label, href: l.href, current: bare(l.match) === here }))}
          menuLabel="Menu"
          menuIcon={<MenuMark />}
          actions={
            <ButtonLink size="sm" href="/download/">
              Download
            </ButtonLink>
          }
        />
        {children}
        <SiteFooter
          brand="NeuralAgent"
          logo={<FrameMark />}
          tagline="Many coding agents, side by side, on your own computer."
          meta={meta}
          columns={FRAME_FOOTER.map((c) => ({
            title: c.title,
            links: c.links.map((l) => ({ label: l.label, href: l.href })),
          }))}
          legal={
            <span className="na-frame-legal">
              © {new Date().getFullYear()} Leandro Probst ·{" "}
              <a href={`${GITHUB}/blob/main/LICENSE`} target="_blank" rel="noopener noreferrer">
                AGPL-3.0
              </a>
            </span>
          }
          extra={<SiteAppearance />}
        />
      </SitePage>
    </FluidApp>
  );
}
