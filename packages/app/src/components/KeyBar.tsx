import { haptic } from "@neuralagent/ui";
import {
  ArrowDownIcon,
  ArrowLeftIcon,
  ArrowRightIcon,
  ArrowUpIcon,
  ChatComposer,
  ControlIcon,
  CopyIcon,
  EllipsisIcon,
  EscapeIcon,
  GlassGroup,
  GlassGroupButton,
  KeyboardIcon,
  ReturnIcon,
  TabIcon,
} from "fluid-goo";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { CTRL_LETTERS, ctrlSeq, SEQ } from "../lib/termKeys";
import { useClient, usePlatform } from "../lib/store";
import { isImage, pastedImages, pathToken, uploadFile } from "./claude/files";
import { showTerminalText } from "./TerminalText";

/**
 * Phones: the keys a phone keyboard lacks, as one capsule of glass right above the keyboard
 * (type · Esc · Tab · up · down · Enter · more). The terminal takes everything else. On the
 * agent's screen the row sits in the shell's dock and rides the keyboard with it.
 *
 * - The terminal itself takes no keyboard on touch (TerminalView: Android IMEs garble xterm input).
 *   "Type" opens a composer above the keys (autocorrect and dictation work; images upload and
 *   land as a path) and brings the keyboard up; sending writes the line plus Enter.
 * - "More" opens a second row that scrolls sideways: Ctrl, left and right, select text, then
 *   ⇧Tab, y / n and digits for menus.
 * - Ctrl is sticky: tap it, then a letter, either on the row it shows (^C ^D ^Z …) or typed on
 *   the keyboard. Tap it again to let go.
 * - Arrows repeat while held.
 */
export function KeyBar({ sid }: { sid: string }) {
  const client = useClient();
  const [ctrl, setCtrl] = useState(false);
  const [more, setMore] = useState(false);
  const [line, setLine] = useState(false);
  // An image pasted into the terminal opens the typing line with it.
  const [pending, setPending] = useState<File[]>([]);
  useEffect(() => {
    const on = (e: Event) => {
      setLine(true);
      setPending((p) => [...p, (e as CustomEvent<File>).detail]);
    };
    window.addEventListener("na-paste-image", on);
    return () => window.removeEventListener("na-paste-image", on);
  }, []);
  const send = (seq: string) => {
    haptic("select");
    client.write(sid, seq);
  };
  const toggle = (set: (f: (v: boolean) => boolean) => void) => () => {
    haptic("select");
    set((v) => !v);
  };

  // Ctrl + a key typed on the keyboard (hardware keys on keydown; Android IMEs on beforeinput).
  useEffect(() => {
    if (!ctrl) return;
    const hit = (ch: string | null | undefined, e: Event) => {
      const seq = ch ? ctrlSeq(ch) : null;
      if (!seq) return;
      e.preventDefault();
      e.stopPropagation();
      client.write(sid, seq);
      setCtrl(false);
    };
    const down = (e: KeyboardEvent) => e.key.length === 1 && !e.metaKey && hit(e.key, e);
    const input = (e: InputEvent) => e.inputType === "insertText" && hit(e.data, e);
    document.addEventListener("keydown", down, true);
    document.addEventListener("beforeinput", input, true);
    return () => {
      document.removeEventListener("keydown", down, true);
      document.removeEventListener("beforeinput", input, true);
    };
  }, [ctrl, client, sid]);

  return (
    <div className="na-keys" data-no-swipe>
      {line && <LineInput sid={sid} pending={pending} onTaken={() => setPending([])} />}
      {more && (
        <div className="na-keys__more" role="toolbar" aria-label="More keys">
          <GlassGroup>
            <Key icon={<ControlIcon />} aria="Control" pressed={ctrl} onPress={toggle(setCtrl)} />
            <Key icon={<ArrowLeftIcon />} aria="Left" repeat onPress={() => send(SEQ.left)} />
            <Key icon={<ArrowRightIcon />} aria="Right" repeat onPress={() => send(SEQ.right)} />
            <Key icon={<CopyIcon />} aria="Select and copy text" onPress={() => showTerminalText(sid)} />
          </GlassGroup>
          <GlassGroup>
            {ctrl ? (
              CTRL_LETTERS.map((l) => (
                <Key
                  key={l}
                  label={`^${l}`}
                  aria={`Control ${l}`}
                  onPress={() => {
                    send(ctrlSeq(l)!);
                    setCtrl(false);
                  }}
                />
              ))
            ) : (
              <>
                <Key label="⇧Tab" aria="Shift Tab" onPress={() => send(SEQ.shiftTab)} />
                {["y", "n", "1", "2", "3", "4"].map((k) => (
                  <Key key={k} label={k} onPress={() => send(k)} />
                ))}
              </>
            )}
          </GlassGroup>
        </div>
      )}
      <div className="na-keys__row" role="toolbar" aria-label="Terminal keys">
        <GlassGroup>
          <Key icon={<KeyboardIcon />} aria="Type to the agent" pressed={line} onPress={toggle(setLine)} />
          <Key icon={<EscapeIcon />} aria="Escape" onPress={() => send(SEQ.esc)} />
          <Key icon={<TabIcon />} aria="Tab" onPress={() => send(SEQ.tab)} />
          <Key icon={<ArrowUpIcon />} aria="Up" repeat onPress={() => send(SEQ.up)} />
          <Key icon={<ArrowDownIcon />} aria="Down" repeat onPress={() => send(SEQ.down)} />
          <Key icon={<ReturnIcon />} aria="Enter" onPress={() => send(SEQ.enter)} />
          <Key icon={<EllipsisIcon />} aria="More keys" pressed={more} onPress={toggle(setMore)} />
        </GlassGroup>
      </div>
    </div>
  );
}

// Keep the terminal (and the on-screen keyboard) focused while tapping keys.
const keep = (e: { preventDefault: () => void }) => e.preventDefault();

function Key({ icon, label, aria, onPress, pressed, repeat }: {
  icon?: ReactNode;
  label?: string;
  aria?: string;
  onPress: () => void;
  /** A toggle (Type, Ctrl, More): aria-pressed and lit. */
  pressed?: boolean;
  /** Repeats while held (arrows). */
  repeat?: boolean;
}) {
  const timer = useRef<number | null>(null);
  const fired = useRef(false);
  const stop = () => {
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = null;
  };
  useEffect(() => stop, []);
  return (
    <GlassGroupButton
      icon={icon}
      label={label}
      active={pressed}
      aria-label={aria}
      className={label ? "na-keys__key" : undefined}
      onPointerDown={(e) => {
        keep(e);
        if (!repeat) return;
        fired.current = false;
        const tick = (ms: number) => {
          timer.current = window.setTimeout(() => {
            fired.current = true;
            onPress();
            tick(70);
          }, ms);
        };
        tick(380);
      }}
      onPointerUp={stop}
      onPointerLeave={stop}
      onPointerCancel={stop}
      onClick={() => {
        // A held arrow already sent its keys.
        if (repeat && fired.current) {
          fired.current = false;
          return;
        }
        onPress();
      }}
    />
  );
}

/** A line to type in (autocorrect and dictation work), with image upload and paste. */
function LineInput({ sid, pending, onTaken }: { sid: string; pending: File[]; onTaken: () => void }) {
  const client = useClient();
  const platform = usePlatform();
  const [text, setText] = useState("");
  const [note, setNote] = useState("");
  const pick = useRef<HTMLInputElement>(null);
  // Images go to the host; the path lands in the line, ready to send with the prompt.
  const add = async (files: File[]) => {
    const imgs = files.filter(isImage);
    if (!imgs.length) return;
    setNote("Uploading the image");
    try {
      const paths = await Promise.all(imgs.map((f) => uploadFile(client, sid, f)));
      setText((t) => `${t}${t && !/\s$/.test(t) ? " " : ""}${paths.map(pathToken).join(" ")} `);
      setNote("");
    } catch (e) {
      setNote((e as Error).message);
    }
  };
  useEffect(() => {
    if (!pending.length) return;
    onTaken();
    void add(pending);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pending]);
  const submit = (line: string) => {
    // Text first, Enter a moment later: agents read text and CR in one chunk as a paste.
    if (line) client.write(sid, line);
    setText("");
    setTimeout(() => client.write(sid, "\r"), line ? 60 : 0);
  };
  return (
    <>
      <ChatComposer
        autoFocus
        value={text}
        onValueChange={setText}
        onSubmit={submit}
        onAttach={() => pick.current?.click()}
        attachLabel="Add a photo or image"
        placeholder="Type to the agent"
        aria-label="Type to the agent"
        maxRows={4}
        footer={
          note ? (
            <p className="na-keys__note" role="status">
              {note}
            </p>
          ) : undefined
        }
        inputProps={{
          enterKeyHint: "send",
          autoCapitalize: "off",
          autoCorrect: "off",
          spellCheck: false,
          onPaste: (e) => {
            const got = pastedImages(e, platform.readClipboardImage);
            if (got) void got.then((f) => (f.length ? add(f) : undefined));
          },
        }}
      />
      <input
        ref={pick}
        type="file"
        accept="image/*"
        multiple
        hidden
        onChange={(e) => {
          void add(Array.from(e.target.files ?? []));
          e.target.value = "";
        }}
      />
    </>
  );
}
