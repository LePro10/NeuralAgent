// Settings → Appearance → Screen corners (phones only): the radius of the screen-edge light. Auto
// uses the real corner where the app can know it (see `components/phone/screenCorners.ts`); the
// slider sets an own value. While you drag, the real edge light shows around the whole screen.
import { IntelligenceLight, SegmentedControl, SettingRow, SettingsGroup, Slider } from "fluid-goo";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { MAX_CORNER, setOwnCorner, useScreenCorners } from "../phone/screenCorners";
import { Value } from "./kit";

/** Touch devices (phones and tablets): the only place the screen has corners to follow. */
export const hasScreenCorners = () => typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;

export function ScreenCorners() {
  const { own, effective, auto, autoApplies } = useScreenCorners();
  const [showing, setShowing] = useState(false);
  const hide = useRef<number>(0);
  useEffect(() => () => clearTimeout(hide.current), []);
  /** The preview stays a moment after the last change (a keyboard step, a lifted finger). */
  const peek = (linger = 900) => {
    clearTimeout(hide.current);
    setShowing(true);
    hide.current = window.setTimeout(() => setShowing(false), linger);
  };
  const detected = auto === null ? "none" : `${Math.round(auto)} px`;
  const custom = own !== null;
  return (
    <SettingsGroup
      title="Screen corners"
      footer={
        autoApplies
          ? "How round the light on the screen's edge is. Auto uses this phone's real corners when the app can read them; if it looks off, set your own."
          : "In a browser tab the page does not reach the screen corners, so Auto is square. Add the page to your Home Screen, or set your own."
      }
    >
      <SettingRow
        data-setting="screen-corners"
        label="Corner radius"
        description={custom ? "Your own value" : autoApplies ? `Auto: ${detected}` : "Auto: square in a browser tab"}
        keywords={["screen", "corner", "round", "radius", "edge", "light", "border"]}
        control={
          <SegmentedControl
            aria-label="Corner radius"
            size="sm"
            options={[
              { value: "auto", label: "Auto" },
              { value: "own", label: "Custom" },
            ]}
            value={custom ? "own" : "auto"}
            onValueChange={(v) => {
              if (v === "auto") setOwnCorner(null);
              else setOwnCorner(Math.round(auto ?? effective));
              peek();
            }}
          />
        }
      />
      {custom && (
        <SettingRow
          data-setting="screen-corners-value"
          label="Radius"
          description="Drag to see the light on your screen's edge"
          control={
            <span className="na-set-controls" onPointerDown={() => peek(60_000)} onPointerUp={() => peek()} onPointerCancel={() => peek()}>
              <Slider
                className="na-set-slider"
                aria-label="Corner radius in pixels"
                min={0}
                max={MAX_CORNER}
                step={1}
                value={Math.round(own)}
                onValueChange={(v) => {
                  setOwnCorner(v);
                  peek(60_000);
                }}
                onValueCommit={() => peek()}
              />
              <Value>{Math.round(own)} px</Value>
            </span>
          }
        />
      )}
      {showing &&
        createPortal(
          <div className="na-set-corners" aria-hidden style={{ "--fg-ai-radius": `${effective}px` } as React.CSSProperties}>
            <IntelligenceLight active variant="edge" tone="attention" entrance="glow" />
          </div>,
          document.body,
        )}
    </SettingsGroup>
  );
}
