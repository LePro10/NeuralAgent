// How a page sits in the desktop window (D96). Pages call `<Page title actions …>` (from
// `@neuralagent/ui`) and never know the shell; this is the frame the desktop window gives them
// through `PageFrameContext`:
//
//   title, back, actions → the window's toolbar row (the page's name is said once, there)
//   eyebrow              → a quiet second word next to the title
//   heading, header      → the top of the content
//   children             → Fluid Goo's `Page` (gutter that grows with the window, width cap),
//                          inside the one scroll container of the page
//
// The old light props (`place`, `signal`, `ambient*`, `reveal`) are not drawn: the window has one light.
import { ChevronLeftIcon, Page as GooPage, ToolbarButton } from "fluid-goo";
import { useNavBack, type PageProps } from "@neuralagent/ui";
import { createContext, useContext, useEffect, useId, useLayoutEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";

/** Content width caps, as the pages were written for: a reading column, or `wide`. */
const WIDTH = 920;
const WIDTH_WIDE = 1240;

export interface FrameHost {
  /** Toolbar element for back + title. */
  lead: HTMLElement | null;
  /** Toolbar element for the page's actions. */
  actions: HTMLElement | null;
  /** The frame on top: only it speaks in the toolbar (a page may mount a second one for a moment). */
  top: string | null;
  enter: (id: string) => void;
  leave: (id: string) => void;
  /** Content is under the toolbar: the window draws its hairline. */
  setScrolled: (scrolled: boolean) => void;
}

export const FrameHostContext = createContext<FrameHost | null>(null);

/** The page's name in the toolbar: headline weight, with an optional quiet second word. */
export function ToolbarTitle({ title, detail }: { title: ReactNode; detail?: ReactNode }) {
  return (
    <h1 className="na-bar__title">
      <span className="na-bar__title-text">{title}</span>
      {detail != null && detail !== "" && <span className="na-bar__title-detail">{detail}</span>}
    </h1>
  );
}

export function DesktopPageFrame({ title, eyebrow, actions, backLabel, onBack, header, children, wide, heading, scrollRef, scrollTopKey, className }: PageProps) {
  const host = useContext(FrameHostContext);
  const id = useId();
  const scroller = useRef<HTMLDivElement | null>(null);
  const inherited = useNavBack();
  const back = onBack ? { label: backLabel ?? "Back", onBack } : inherited;

  const enter = host?.enter;
  const leave = host?.leave;
  useLayoutEffect(() => {
    enter?.(id);
    return () => leave?.(id);
  }, [enter, leave, id]);
  const speaking = !!host && host.top === id;

  // The toolbar's hairline follows this page's scroll position.
  const setScrolled = host?.setScrolled;
  useEffect(() => {
    const el = scroller.current;
    if (!el || !setScrolled || !speaking) return;
    const on = () => setScrolled(el.scrollTop > 2);
    on();
    el.addEventListener("scroll", on, { passive: true });
    return () => {
      el.removeEventListener("scroll", on);
      setScrolled(false);
    };
  }, [setScrolled, speaking]);

  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    scroller.current?.scrollTo({ top: 0, behavior: "smooth" });
  }, [scrollTopKey]);

  return (
    <div
      ref={(n) => {
        scroller.current = n;
        if (scrollRef) scrollRef.current = n;
      }}
      className={"na-page" + (className ? ` ${className}` : "")}
    >
      {speaking &&
        host.lead &&
        createPortal(
          <>
            {back && (
              <ToolbarButton icon={<ChevronLeftIcon size={17} weight="semibold" />} aria-label={`Back to ${back.label}`} title={`Back to ${back.label}`} onClick={back.onBack}>
                {back.label}
              </ToolbarButton>
            )}
            <ToolbarTitle title={title} detail={eyebrow} />
          </>,
          host.lead,
        )}
      {speaking && host.actions && actions != null && createPortal(actions, host.actions)}
      <GooPage maxWidth={wide ? WIDTH_WIDE : WIDTH} className="na-page__body">
        {heading != null && <div className="na-page__heading">{heading}</div>}
        {header != null && <div className="na-page__header">{header}</div>}
        {children}
      </GooPage>
    </div>
  );
}
