// How a page sits in the desktop window (D96). Pages call `<Page title actions …>` (from
// `@neuralagent/ui`) and never know the shell; this is the frame the desktop window gives them
// through `PageFrameContext`:
//
//   the page             → a pane, like an agent's (paper, the wall's margins and corner)
//   title, back, actions → the window's toolbar row, which is that pane's head
//   eyebrow              → a quiet second word next to the title
//   heading, header      → the top of the content
//   children             → Fluid Goo's `Page` (gutter that grows with the window, width cap),
//                          inside the one scroll container of the page, which is as tall as the
//                          pane: it fades out under the head
//
// The old light props (`place`, `signal`, `ambient*`, `reveal`) are not drawn: the window has one light.
import { ChevronLeftIcon, GlassGroup, GlassGroupButton, Page as GooPage } from "fluid-goo";
import { useNavBack, type PageProps } from "@neuralagent/ui";
import { createContext, useContext, useEffect, useId, useLayoutEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";

/**
 * One column for every page, a conversation's: its words start on the same x (claude.css
 * `--cc-measure` and `--cc-inset`), so no edge jumps from an agent to Agents to Usage.
 */
const WIDTH = 760 + 2 * 20;

/** How far down each page was left, for as long as the app runs. */
const places = new Map<string, number>();

export interface FrameHost {
  /** Toolbar element for back + title. */
  lead: HTMLElement | null;
  /** Toolbar element for the page's actions. */
  actions: HTMLElement | null;
  /** The frame on top: only it speaks in the toolbar (a page may mount a second one for a moment). */
  top: string | null;
  enter: (id: string) => void;
  leave: (id: string) => void;
}

export const FrameHostContext = createContext<FrameHost | null>(null);

/** The page's name in the toolbar: headline weight, with an optional quiet second word. Bare: no capsule around a title. */
export function TitleText({ title, detail }: { title: ReactNode; detail?: ReactNode }) {
  return (
    <h1 className="na-bar__title">
      <span className="na-bar__title-text">{title}</span>
      {detail != null && detail !== "" && <span className="na-bar__title-detail">{detail}</span>}
    </h1>
  );
}

export function DesktopPageFrame({ title, eyebrow, actions, backLabel, onBack, header, children, heading, scrollRef, scrollTopKey, placeKey, className }: PageProps) {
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

  const at = placeKey ?? (typeof title === "string" ? title : "");
  useLayoutEffect(() => {
    if (scroller.current) scroller.current.scrollTop = places.get(at) ?? 0;
    // (Only when it comes: another place while it is open moves nothing under the reader.)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    scroller.current?.scrollTo({ top: 0, behavior: "smooth" });
  }, [scrollTopKey]);

  return (
    <div className="na-sheet">
    <div
      ref={(n) => {
        scroller.current = n;
        if (scrollRef) scrollRef.current = n;
      }}
      onScroll={(e) => e.target === e.currentTarget && places.set(at, e.currentTarget.scrollTop)}
      className={"na-page" + (className ? ` ${className}` : "")}
    >
      {speaking &&
        host.lead &&
        createPortal(
          <>
            {back && (
              <GlassGroup bare size="sm" className="na-bar__back">
                <GlassGroupButton icon={<ChevronLeftIcon size={17} weight="semibold" />} aria-label={`Back to ${back.label}`} title={`Back to ${back.label}`} onClick={back.onBack} />
              </GlassGroup>
            )}
            <TitleText title={title} detail={eyebrow} />
          </>,
          host.lead,
        )}
      {speaking && host.actions && actions != null && createPortal(actions, host.actions)}
      <GooPage enter={false} maxWidth={WIDTH} className="na-page__body">
        {heading != null && <div className="na-page__heading">{heading}</div>}
        {header != null && <div className="na-page__header">{header}</div>}
        {children}
      </GooPage>
    </div>
    </div>
  );
}
