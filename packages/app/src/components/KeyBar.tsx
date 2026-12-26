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
  GlassGroup,
  GlassGroupButton,
  ReturnIcon,
  TabIcon,
} from "fluid-goo";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { CTRL_LETTERS, ctrlSeq, SEQ } from "../lib/termKeys";
import { useClient, useDaemon, usePlatform } from "../lib/store";
import { guarded, pressKey } from "./claude/actions";
import { isImage, pastedImages, pathToken, uploadFile } from "./claude/files";
import { showTerminalText } from "./TerminalText";

/**
 * Phones: how you talk to an agent that has no chat (Codex, Gemini, a shell, a Claude agent's
 * terminal). On the agent's screen it sits in the shell's dock and rides the keyboard.
 *
 * - The prompt field is always there, at the bottom like a chat's composer: the terminal itself
 *   takes no keyboard on touch (TerminalView: Android IMEs garble xterm input). Autocorrect and
 *   dictation work; images upload and land as a path; sending writes the line plus Enter. It does
 *   not take focus by itself: the keyboard comes up when you tap it.
 * - One row of the keys a phone keyboard lacks and a terminal needs to answer a CLI's menus and
 *   to stop it: Esc · Tab · up · down · Enter · ^C · more.
 * - "More" opens a second row that scrolls sideways: left and right, ⇧Tab, Ctrl, y / n and digits
 *   for menus, and select text.
 * - Ctrl is sticky: tap it, then a letter, either on the row it shows (^C ^D ^Z …) or typed on
 *   the keyboard. Tap it again to let go.
 * - Arrows repeat while held.
 */
export function KeyBar({ sid }: { sid: string }) {
  const client = useClient();
  const [ctrl, setCtrl] = useState(false);
  const [more, setMore] = useState(false);
  // An image pasted into the terminal goes to the prompt field.
  const [pending, setPending] = useState<File[]>([]);
  useEffect(() => {
    const on = (e: Event) => {
      // (It names no receiver: with the keyboard in a chat's field, that chat is meant.)
      const el = document.activeElement;
      if (el instanceof HTMLTextAreaElement && !el.classList.contains("xterm-helper-textarea") && !el.closest(".na-keys")) return;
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
      {more && (
        <div className="na-keys__more" role="toolbar" aria-label="More keys">
          <GlassGroup bare>
            <Key icon={<ArrowLeftIcon />} aria="Left" repeat onPress={() => send(SEQ.left)} />
            <Key icon={<ArrowRightIcon />} aria="Right" repeat onPress={() => send(SEQ.right)} />
            <Key icon={<ControlIcon />} aria="Control" pressed={ctrl} onPress={toggle(setCtrl)} />
          </GlassGroup>
          <GlassGroup bare>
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
          <GlassGroup bare>
            <Key icon={<CopyIcon />} aria="Select and copy text" onPress={() => showTerminalText(sid)} />
          </GlassGroup>
        </div>
      )}
      <div className="na-keys__row" role="toolbar" aria-label="Terminal keys">
        <GlassGroup bare>
          {/* Words where a symbol would be a riddle (the escape symbol reads as "reload"). */}
          <Key label="esc" aria="Escape" onPress={() => send(SEQ.esc)} />
          <Key icon={<TabIcon />} aria="Tab" onPress={() => send(SEQ.tab)} />
          <Key icon={<ArrowUpIcon />} aria="Up" repeat onPress={() => send(SEQ.up)} />
          <Key icon={<ArrowDownIcon />} aria="Down" repeat onPress={() => send(SEQ.down)} />
          <Key icon={<ReturnIcon />} aria="Enter" onPress={() => send(SEQ.enter)} />
          <Key label="^C" aria="Control C: stop what it is doing" onPress={() => send(SEQ.interrupt)} />
          <Key icon={<EllipsisIcon />} aria="More keys" pressed={more} onPress={toggle(setMore)} />
        </GlassGroup>
      </div>
      <LineInput sid={sid} pending={pending} onTaken={() => setPending([])} />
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
  const shell = useDaemon((c) => (c.state?.profiles.find((p) => p.id === c.state?.sessions[sid]?.profile_id)?.engine ?? "shell") === "shell");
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
  // Claude may ask something in the moment a line goes out, and its Enter would say yes. So the
  // daemon types it only while nothing is asked; sent once more, it is meant for the question.
  const claude = useDaemon((c) => c.state?.profiles.find((p) => p.id === c.state?.sessions[sid]?.profile_id)?.engine === "claude");
  const meant = useRef(false);
  const submit = async (line: string) => {
    setText("");
    // Text first, Enter a moment later: agents read text and CR in one chunk as a paste.
    const enter = () => new Promise((r) => setTimeout(r, line ? 60 : 0));
    if (!claude || !guarded(client) || meant.current) {
      meant.current = false;
      setNote("");
      if (line) client.write(sid, line);
      await enter();
      return client.write(sid, "\r");
    }
    let typed = false;
    try {
      if (line) await pressKey(client, sid, line);
      typed = !!line;
      await enter();
      await pressKey(client, sid, "\r");
      setNote("");
    } catch (e) {
      if (typed) return setNote("Claude asks something now. Your words wait in its field.");
      meant.current = (e as { code?: string }).code === "conflict";
      setText((t) => (t ? `${line} ${t}` : line));
      setNote(meant.current ? "Claude asks something. Send again to type this into the question." : (e as Error).message);
    }
  };
  return (
    <>
      <ChatComposer
        value={text}
        onValueChange={setText}
        onSubmit={(line) => void submit(line)}
        onAttach={() => pick.current?.click()}
        attachLabel="Add a photo or image"
        placeholder={shell ? "Type a command" : "Type to the agent"}
        aria-label={shell ? "Type a command" : "Type to the agent"}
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
