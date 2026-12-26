// A setting that is a matter of taste: a few choices side by side, each a small picture of what it does, as macOS
// shows its appearance choices. The pictures are the app's own parts, so they follow the theme, the accent and
// the rest of the look by themselves. Radio buttons underneath: the arrow keys and a screen reader know them.
import { haptic } from "@neuralagent/ui";
import { useId, type ReactNode } from "react";
import { useWindowState } from "../workspace/windowState";

export interface PictureOption<T extends string> {
  value: T;
  label: string;
  picture: ReactNode;
}

export function PictureChoice<T extends string>({ anchor, label, description, value, options, onChange }: {
  /** Names it for search (`data-setting`). */
  anchor: string;
  label: string;
  description?: string;
  value: T;
  options: readonly PictureOption<T>[];
  onChange: (v: T) => void;
}) {
  const id = useId();
  // In a window that is put away the small lights rest too, as the panes' do (workspace.css).
  const seen = useWindowState().visible;
  return (
    <div className="na-set-pick" data-light-still={seen ? undefined : "all"} data-setting={anchor} role="radiogroup" aria-labelledby={id} aria-describedby={description && `${id}-what`}>
      <span className="na-set-pick__label" id={id}>
        {label}
      </span>
      {description && (
        <span className="na-set-pick__what" id={`${id}-what`}>
          {description}
        </span>
      )}
      <span className="na-set-pick__options">
        {options.map((o) => (
          <label key={o.value} className="na-set-pick__option">
            <input
              type="radio"
              name={id}
              value={o.value}
              checked={o.value === value}
              onChange={() => {
                haptic("select");
                onChange(o.value);
              }}
            />
            {/* (Real buttons may be in it: nothing in a picture can be pressed or gets the keyboard.) */}
            <span className="na-set-pick__picture" aria-hidden inert>
              {o.picture}
            </span>
            <span className="na-set-pick__name">{o.label}</span>
          </label>
        ))}
      </span>
    </div>
  );
}
