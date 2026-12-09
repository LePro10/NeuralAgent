// The phone's page frame (D96): what `<Page>` from @neuralagent/ui becomes on a phone. One title
// (Fluid Goo's NavigationBar: large on a tab's root, inline on a pushed page, where the pane
// stack's bar makes Back), one scroller (the pane's), and the content. Pages that are not rebuilt
// yet sit in it unchanged.
import type { PageProps } from "@neuralagent/ui";
import { NavigationBar, cx, useMobileShell, usePaneStack } from "fluid-goo";
import { useEffect, useLayoutEffect, useRef, type RefObject } from "react";

/** Back is the chevron alone: at 360 px the page's own name needs the room next to its buttons. */
const NO_WORDS = <></>;

export function PhonePageFrame({ title, eyebrow, actions, header, children, heading, scrollRef, scrollTopKey, className }: PageProps) {
  const pane = usePaneStack();
  const scroller = useMobileShell()?.scroller ?? null;
  const root = !pane || pane.index === 0;

  // A page that scrolls itself (Autopilot's chat) gets the pane's scroller.
  useLayoutEffect(() => {
    if (!scrollRef) return;
    (scrollRef as RefObject<HTMLElement | null>).current = scroller;
  }, [scrollRef, scroller]);

  // The shown tab tapped again: back to the top.
  const seen = useRef(scrollTopKey);
  useEffect(() => {
    if (seen.current === scrollTopKey) return;
    seen.current = scrollTopKey;
    scroller?.scrollTo({ top: 0, behavior: "smooth" });
  }, [scrollTopKey, scroller]);

  const sub = eyebrow ? <p className="na-phone__sub">{eyebrow}</p> : null;
  const accessory =
    root && (sub || header) ? (
      <div className="na-phone__accessory">
        {sub}
        {header}
      </div>
    ) : undefined;

  return (
    <>
      <NavigationBar title={heading ?? title} titleDisplay={root ? "large" : "inline"} trailing={actions || undefined} accessory={accessory} backTitle={NO_WORDS} />
      <div className={cx("na-phone__page", !root && "na-phone__page--inline", className)}>
        {!root && (sub || header) && (
          <div className="na-phone__accessory">
            {sub}
            {header}
          </div>
        )}
        {children}
      </div>
    </>
  );
}
