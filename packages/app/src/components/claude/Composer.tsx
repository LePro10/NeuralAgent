/**
 * The chat's composer: the library's `ClaudeCodeComposer`, wired to the CLI. One glass with the
 * field, the mode and model pills, the context gauge, the `/` commands and `@` files, the
 * attachments, the queue, the activity tray, rewind and usage; the Gate (what Claude asks right
 * now) grows out of the same glass.
 *
 * Everything that must outlive it (draft, uploads, queue) lives in `useChatSession`; this
 * component may unmount when its pane loses focus.
 */
import type { CvCommand, CvMeta, CvTask, Session } from "@neuralagent/protocol";
import { Button, ArrowUpIcon, CameraIcon, ChevronLeftForwardslashChevronRightIcon, DocTextIcon, MacwindowIcon, MicIcon, PhotoIcon, SquareAndArrowDownIcon, type AgentCommand, type ComposerTrayItem } from "fluid-goo";
import { Dialog } from "../Dialog";
import { inOrder, toast } from "@neuralagent/ui";
import { claudeCodeModes, ClaudeCodeComposer, ComposerPill, type ClaudeCodeCommandInfo, type PermissionModeOption, type RewindAction } from "fluid-goo/claude-code";
import { memo, useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type RefObject } from "react";
import { isThere, keysTaken } from "../../lib/keyboard";
import { useClient, usePlatform } from "../../lib/store";
import { act, armRewind, cycleMode, guarded, interrupt, memoryPrompt, pressKey, rewindDistance, rewindSteps, runKeys, sendPrompt, serverActions, shellSteps } from "./actions";
import { commandLine, mergeCommands, opensDialog, saveRecent, type Command } from "./commands";
import { activityRows, checkpointRows, commandOptions, contextData, effortRows, findCommand, kitControl, modelRows, modelValue, rewindWhat, shownModes, usageData } from "./composerData";
import { useNarrow, useRel } from "./cwd";
import { requestSettingsSection } from "../../lib/settingsRoute";
import { NO_PAST, type Past } from "./bounded";
import type { Entry } from "./entries";
import { putInDraft } from "../files/send";
import { filesOf, pastedImages, readClipboardFiles } from "./files";
import { inBrief } from "./asks";
import type { Gate } from "./Gate";
import { fastOf } from "./metaInfo";
import { ADVISORS, advisorValue, DEFAULT_EFFORT, MODES, modeOf } from "./models";
import type { Step } from "./promptState";
import { RunNote } from "./RunNote";
import { bare, SEND_NOW, takeBackKeys } from "./queue";
import type { LastError } from "./transcriptData";
import { readable } from "./toolText";
import { flash, refused, type ChatSession } from "./useChatSession";
import { useDictation } from "./useDictation";
import { useEndedAt, useStripItems } from "./useWork";
import { canStop, kindOf } from "./work";

/** A value the CLI confirms a moment later (model, effort, fast): show the choice until then. */
function usePending<T>(actual: T, ms = 6000): [T, (next: T) => void] {
  const [pending, setPending] = useState<{ v: T } | null>(null);
  useEffect(() => setPending(null), [actual]);
  useEffect(() => {
    if (!pending) return;
    const t = setTimeout(() => setPending(null), ms);
    return () => clearTimeout(t);
  }, [pending, ms]);
  return [pending ? pending.v : actual, (v) => setPending({ v })];
}

const say = (m: string) => void toast(m, { tone: "neutral" });

const KIT_MODES = new Map(claudeCodeModes.map((m) => [m.value, m]));
/** Commands the kit's composer runs itself once it has their props (`advisors`, `onRename`). */
const KIT_OWN: ReadonlySet<string> = new Set(["advisor", "rename"]);

export interface ComposerProps {
  session: Session;
  meta: CvMeta;
  chat: ChatSession;
  /** The conversation, only while the rewind list is open: nothing else in here needs it. */
  history: { entries: Entry[]; past: Past } | null;
  /** The error the last turn ended with. */
  error: LastError | null;
  tasks: CvTask[];
  busy: boolean;
  phone: boolean;
  /** The focused pane of its wall: the composer does not rest (the light does not depend on it). */
  focused: boolean;
  /** …and it has the keyboard: the field takes focus (false while its wall is kept behind, R19). */
  keys: boolean;
  /** The conversation is on its way: what it would say of the model and the time is not known yet. */
  loading?: boolean;
  /** Nothing said yet: the greeting placeholder. */
  empty: boolean;
  /** What Claude asks right now. */
  gate: Gate;
  field: RefObject<HTMLTextAreaElement | null>;
  /** A command that needs the terminal UI was sent, or the owner asked for the terminal. */
  onTerminal: (why: string) => void;
  /** A line goes to the CLI while it is idle; `show`: it starts a turn (drawn at once as the owner's message). Returns how to take it back. */
  onSent: (text: string, show: boolean) => () => void;
  onSubmitted: () => void;
  /** Opens a subagent's transcript. */
  onAgent: (task: CvTask) => void;
  /** Opens a shell's or a monitor's output. */
  onOutput: (task: CvTask) => void;
  /** Ctrl+T: shows or folds Claude's checklist (only when there is one). */
  onTodoToggle?: () => void;
  /** The tray's panel, opened from elsewhere (a badge in the app). */
  activityOpen: boolean;
  onActivityOpenChange: (open: boolean) => void;
}

/** Memoised: it draws when something in it changes, not on every line Claude writes. */
export const Composer = memo(function Composer({ session, meta, chat, history, error, tasks, busy, phone, focused, keys, loading, empty, gate, field, onTerminal, onSent, onSubmitted, onAgent, onOutput, onTodoToggle, activityOpen, onActivityOpenChange }: ComposerProps) {
  // The light while Claude works is the field's own ring (`light`); whether it burns is decided by the
  // chat's (or the phone shell's) `IntelligenceContext` from Settings → Appearance (design.ts), never by
  // focus. `look="accent"`: no coloured frame for the keyboard and no coloured Send at rest (D113).
  const sid = session.id;
  const client = useClient();
  const platform = usePlatform();
  const rel = useRel();
  const narrow = useNarrow();
  const live = serverActions(meta);
  const asking = gate.node !== undefined;
  const photos = useRef<HTMLInputElement>(null);
  const camera = useRef<HTMLInputElement>(null);
  const anyFile = useRef<HTMLInputElement>(null);
  const modeNow = useRef(meta.mode);
  modeNow.current = meta.mode;

  /** Keys an older daemon gets one by one are done before the next line goes out. */
  const typing = useRef<Promise<unknown>>(Promise.resolve());
  const line = useCallback((t: string) => typing.current.then(() => sendPrompt(client, sid, t)), [client, sid]);
  const prompt = useCallback((t: string) => void line(t).catch(refused), [line]);
  /**
   * Words go to Claude. They are his once the CLI has them: until then they are kept, and a refusal
   * (he asks something first, the session ended) puts them back into the field, files and all.
   */
  const deliver = (text: string, words: string, show: boolean) => {
    const held = chat.hold(text, words);
    const unshow = busy ? chat.noteQueued(text, words) : onSent(text, show);
    line(text).then(held.taken, (e) => (unshow(), held.back(e), refused(e)));
  };
  // Escape and Stop: while Claude asks they answer the card, and only when it has been seen.
  const stop = () => {
    if (asking) return gate.dismiss();
    interrupt(client, sid, live).catch((e: { code?: string }) => e.code !== "conflict" && refused(e));
  };
  // The field is cleared after a send: a line that could not go out comes back.
  const keep = (text: string) => {
    keeping.current = true;
    queueMicrotask(() => (chat.setText(text), (keeping.current = false)));
  };
  /** The field is empty for a moment: its words come back. */
  const keeping = useRef(false);
  /** While Claude asks, only an answer goes out. */
  const first = (text: string) => (say("Answer Claude first. Your words stay here."), keep(text));

  // ── commands: the daemon's list (built-ins, custom commands, skills) over our catalogue ──
  const [daemonCommands, setDaemonCommands] = useState<CvCommand[]>([]);
  const lastFetch = useRef(0);
  const slash = chat.text.startsWith("/");
  useEffect(() => {
    // A resting pane asks once it takes the keyboard (a wall of panes would ask all at once).
    if (!focused && !slash) return;
    // Commands change (new files in ~/.claude/commands, skills): look again when the list opens.
    if (lastFetch.current && (!slash || Date.now() - lastFetch.current < 15_000)) return;
    lastFetch.current = Date.now();
    client.req<CvCommand[]>({ m: "cv_commands", p: { sid } }).then(setDaemonCommands).catch(() => {});
  }, [client, sid, slash, focused]);
  const commands = useMemo(() => mergeCommands(daemonCommands), [daemonCommands]);
  const commandList = useMemo(() => commandOptions(commands, phone), [commands, phone]);
  const [confirm, setConfirm] = useState<{ c: Command; line: string } | null>(null);

  /** A command line goes to the CLI; one that opens a terminal menu brings the terminal up. */
  const runLine = (text: string, c?: Command, words = text) => {
    if (asking) return first(text);
    const name = /^\/([\w:.-]+)/.exec(text)?.[1];
    if (name) saveRecent(name);
    const held = chat.hold(text, words);
    let unshow = () => {};
    if (opensDialog(text, commands) || (c?.kind === "native" && !text.includes(" "))) onTerminal(`/${name ?? ""}`);
    // A skill or custom command starts a turn: shown at once; the rest only waits to be seen in the transcript.
    else if (!busy) unshow = onSent(text, (c ?? (name ? findCommand(commands, name) : undefined))?.kind === "prompt");
    line(text).then(held.done, (e) => (unshow(), held.back(e), refused(e)));
    onSubmitted();
  };

  const onCommand = (command: AgentCommand, args: string, info: ClaudeCodeCommandInfo): boolean | void => {
    const c = findCommand(commands, command.name);
    if (!c) return;
    // Model, effort, fast, context, usage, tasks, rewind, advisor, rename: the composer's own control,
    // when it has one (it calls back below, and that types the command into the CLI).
    if ((kitControl(c) || KIT_OWN.has(c.name)) && info.builtIn) return void saveRecent(c.name);
    if (asking) return first(chat.text || commandLine(c, args)), true;
    // A custom command or a skill takes the files along; a built-in one leaves them for the next message.
    const files = c.kind === "prompt" && !chat.uploading && !broken && chat.chips.length > 0;
    const line = files ? chat.outgoing(commandLine(c, args), true) : commandLine(c, args);
    if (c.confirm) return setConfirm({ c, line }), true;
    runLine(line, c, commandLine(c, args));
    if (files) chat.sent();
    return true;
  };

  // ── send ──
  const broken = chat.chips.some((c) => c.state === "error");
  /**
   * What stood in the field when Claude asked was meant for something else: Enter does not make it
   * the answer, only the button that says so. Words begun after that (the field was empty once
   * while this card stood there) are the answer to it.
   */
  const has = chat.text.trim() !== "" || chat.chips.length > 0;
  const draft = useRef<{ id: string | null; before: boolean }>({ id: null, before: false });
  if (draft.current.id !== gate.id) draft.current = { id: gate.id, before: gate.id !== null && has };
  else if (!has && !keeping.current) draft.current.before = false;
  const enterAnswers = !draft.current.before && chat.text.trim() !== "";
  /** `said`: from the button that names it. */
  const onSubmit = (text: string, said = false) => {
    const words = text.trim();
    if (chat.uploading) return flash("Wait for the attachments to finish uploading."), keep(text);
    if (broken) return flash("A file did not upload. Try it again or remove it."), keep(text);
    // A command stays the first thing in the line; the CLI makes pictures only of what stands before the words.
    const t = chat.outgoing(words, words.startsWith("/"));
    if (!t) return;
    if (asking) {
      // While Claude asks, a message is the answer: the reason to deny, the feedback on a plan.
      if (gate.placeholder === undefined) return first(text);
      if (!said && !enterAnswers) return say(`Not sent. “${gate.reply}” sends it as your answer.`), keep(text);
      const went = gate.send(t);
      // (The card came a moment ago: this Enter was not meant for it. The next one is.)
      if (!went) return keep(text);
      const held = chat.hold(t, words);
      went.then(held.done, held.back);
    } else if (chat.note) {
      // A note is words: files stay for the next message.
      const body = words.replace(/^#\s*/, "");
      if (!body) return keep(text);
      deliver(memoryPrompt(body), text, true);
      chat.noteDone();
      return onSubmitted();
    } else if (words.startsWith("/")) {
      runLine(t, undefined, words);
    } else {
      deliver(t, words, true);
    }
    // (The field empties itself after its own Enter.)
    if (said) chat.setText("");
    chat.sent();
    onSubmitted();
  };
  const onBash = (command: string) => {
    if (!command.trim()) return;
    if (asking) return first(`!${command}`);
    const held = chat.hold(`!${command.trim()}`, `!${command}`);
    act(client, sid, live, { k: "shell", command: command.trim() }, shellSteps(command)).then(held.done, (e) => (held.back(e), refused(e)));
    onSubmitted();
  };

  // ── permission mode: the CLI only cycles (Shift+Tab), so step until the wanted mode shows ──
  const [switching, setSwitching] = useState<string | null>(null);
  const setMode = async (target: string) => {
    const cur = () => modeNow.current || "default";
    if (cur() === target || switching) return;
    setSwitching(target);
    try {
      if (live) await client.cvAction(sid, { k: "set_mode", mode: target });
      else if (!(await cycleMode(client, sid, cur, target, MODES.length + 1))) flash(`${modeOf(target).label} isn't available in this session.`);
    } catch (e) {
      refused(e);
    } finally {
      setSwitching(null);
    }
  };
  const modes = useMemo(
    () => shownModes(chat.modes, meta.mode).map((m): PermissionModeOption => ({ ...KIT_MODES.get(m.id), value: m.id, label: m.label, description: m.hint })),
    [chat.modes, meta.mode],
  );
  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    // Shift+Tab is the CLI's own key: one press, one step of its cycle.
    // While Claude asks it is the browser's: back to the card, but not straight out of the cycling.
    if (e.key === "Tab" && e.shiftKey && e.currentTarget.getAttribute("aria-expanded") !== "true") {
      if (asking) return void ((e.repeat || !gate.may()) && e.preventDefault());
      e.preventDefault();
      // (In a dialog this key says yes. A daemon that knows refuses it there; the card is on its way.)
      pressKey(client, sid, "\x1b[Z").catch(() => {});
    }
  };

  // ── model, effort, fast ──
  const [model, showModel] = usePending(modelValue(meta.model));
  const [effort, showEffort] = usePending(meta.effort || DEFAULT_EFFORT);
  const fastNow = fastOf(meta);
  const [fast, showFast] = usePending(fastNow ?? false);
  const models = useMemo(() => modelRows(meta), [meta]);
  const efforts = useMemo(effortRows, []);
  const setModel = (m: string) => (showModel(m), void act(client, sid, live, { k: "model", model: m }, [{ prompt: `/model ${m}` }]).catch(refused));
  const setEffort = (l: string) => (showEffort(l), void act(client, sid, live, { k: "effort", level: l }, [{ prompt: `/effort ${l}` }]).catch(refused));
  // Advisor and ultracode: the CLI's own commands (they save the choice in Claude Code's settings, as typed ones do).
  const [advisor, showAdvisor] = usePending<string | null>(advisorValue(meta.advisor));
  const [ultracode, showUltracode] = usePending(meta.ultracode ?? false);
  const setAdvisor = (a: string | null) => (showAdvisor(a), void prompt(a ? `/advisor ${a}` : "/advisor off"));
  const setUltracode = (on: boolean) => (showUltracode(on), void prompt(`/effort ultracode ${on ? "on" : "off"}`));
  const setFast = (on: boolean) => (showFast(on), void act(client, sid, live, { k: "fast", on }, [{ prompt: on ? "/fast on" : "/fast off" }]).catch(refused));

  // ── context, usage ──
  const context = useMemo(() => contextData(meta), [meta]);
  const usage = useMemo(() => usageData(meta), [meta]);

  // ── the activity tray: subagents, shells and monitors besides the main turn ──
  const strip = useStripItems(sid, tasks);
  const endedAt = useEndedAt(sid, tasks);
  const activity = useMemo(() => activityRows(strip, endedAt), [strip, endedAt]);
  const stoppable = live && session.alive && client.has("cv_stop_task");
  const taskOf = (id: string) => tasks.find((t) => t.id === id);
  const onActivityStop = (id: string) => {
    const t = taskOf(id);
    if (!t) return;
    if (!canStop(t))
      return flash(
        kindOf(t) === "agent"
          ? "This agent runs inside the turn: stop the turn to stop it."
          : kindOf(t) === "loop"
            ? "Ask Claude to stop the loop."
            : "This one cannot be stopped from here.",
      );
    void client.cvAction(sid, { k: "stop_task", id }).catch(refused);
  };
  const onActivityOpen = (id: string) => {
    const t = taskOf(id);
    // A loop has nothing to open: its runs are turns of this chat.
    if (!t || kindOf(t) === "loop") return;
    // The list closes in the same step: what opens is a layer over the chat.
    onActivityOpenChange(false);
    (kindOf(t) === "agent" ? onAgent : onOutput)(t);
  };

  // ── rewind: the library's sheet over our checkpoints, played like `/rewind` ──
  // Worked out while the list is open; it keeps the last one while it closes.
  const known = useRef(history);
  if (history) known.current = history;
  const { entries, past } = known.current ?? NO_HISTORY;
  const checkpoints = useMemo(() => checkpointRows(entries, rel, past), [entries, past, rel]);
  const onRewind = (id: string, action: RewindAction) => {
    const distance = rewindDistance(prompts(entries, past), id);
    if (distance === null) return flash("That message is no longer in the conversation.");
    const what = rewindWhat(action);
    const steps: Step[] = [...(busy ? [{ wait: 350 } as Step] : []), ...rewindSteps(distance)];
    // An older daemon's action knows four choices; "summarize up to here" is played by the client's keys there.
    const byDaemon = live && (what !== "summarize-up-to" || guarded(client));
    if (busy && !byDaemon) client.write(sid, "\x1b");
    if (!byDaemon) armRewind(sid, what);
    (byDaemon ? act(client, sid, true, { k: "rewind", message_id: id, what }, steps) : runKeys(client, sid, steps)).catch(refused);
  };

  // ── dictation ──
  const dict = useDictation(client, {
    onText: chat.insert,
    onError: flash,
    // (It stays until it is answered: with it goes the recording.)
    onFailed: (m, again) => void toast("Your recording was not written down", { detail: m, tone: "danger", duration: Infinity, actionLabel: "Try again", undo: again }),
    onLate: (t) => putInDraft(sid, t),
    onNoModel: () => void toast("The speech model is not on this computer yet. Nothing was recorded.", { tone: "neutral", actionLabel: "Voice settings", undo: () => requestSettingsSection("voice", "models") }),
  });
  const hearing = dict.phase === "starting" || dict.phase === "recording";

  // Escape means the nearest thing that goes on: a recording, before Claude's turn. What was said is
  // written down; it is one selection away from gone. (After a click on the microphone
  // WebKit gives the key to whatever is around the button: it does not focus buttons.)
  const stopDictation = useRef(dict.stop);
  stopDictation.current = dict.stop;
  useEffect(() => {
    if (!hearing) return;
    const on = (e: globalThis.KeyboardEvent) => {
      const [t, box] = [e.target as Node, field.current?.closest(".cc-composer")];
      if (e.key !== "Escape" || !box || !(box.contains(t) || t.contains(box))) return;
      e.preventDefault();
      e.stopPropagation();
      stopDictation.current();
    };
    window.addEventListener("keydown", on, true);
    return () => window.removeEventListener("keydown", on, true);
  }, [hearing, field]);

  // ── attachments ──
  const pick = (files: FileList | null) => chat.addFiles(Array.from(files ?? []));
  const pasteButton = async () => {
    // A native shell can read the system clipboard when the WebView cannot.
    const native = await platform.readClipboardImage?.().catch(() => null);
    if (native) return chat.addFiles([native]);
    const r = await readClipboardFiles();
    if (r.files.length) chat.addFiles(r.files);
    else if (r.text) chat.insert(r.text);
    else if (r.error) flash(r.error);
  };
  const tray: ComposerTrayItem[] = [
    { id: "photos", label: "Photos", icon: <PhotoIcon />, onSelect: () => photos.current?.click() },
    ...(phone ? [{ id: "camera", label: "Camera", icon: <CameraIcon />, onSelect: () => camera.current?.click() }] : []),
    { id: "files", label: "Files", icon: <DocTextIcon />, onSelect: () => anyFile.current?.click() },
    // A phone's row holds five drops: pasting is the keyboard's own there, and `!` is typed.
    ...(phone ? [] : [{ id: "paste", label: "Paste from the clipboard", icon: <SquareAndArrowDownIcon />, onSelect: () => void pasteButton() }]),
    ...(phone ? [] : [{ id: "shell", label: "Shell command", icon: <ChevronLeftForwardslashChevronRightIcon />, onSelect: () => (chat.setText(`!${chat.text.replace(/^!/, "")}`), field.current?.focus()) }]),
    { id: "terminal", label: "Open the terminal", icon: <MacwindowIcon />, onSelect: () => onTerminal("") },
  ];
  const attachments = chat.chips.map((c) => ({
    id: c.id,
    name: c.name,
    size: c.size,
    url: c.url || undefined,
    status: c.state === "done" ? ("done" as const) : c.state === "error" ? ("error" as const) : ("uploading" as const),
    ...(c.state === "uploading" && c.progress !== undefined ? { progress: Math.min(0.99, c.progress) } : {}),
  }));

  // ── the banner: what the draft is ──
  // An error is the turn's own line in the transcript: said once. A limit that blocks the next
  // message also says in the empty field when to write it.
  const limit = error && (error.code === "rate_limit" || error.code === "overloaded") ? error : null;
  const resets = limit && /resets?\s+([^·\n(]*)/i.exec(limit.text)?.[1]?.trim();
  const hears = { idle: null, starting: "Starting", recording: "Listening", writing: "Writing it down" }[dict.phase];
  // The kit's own line for `!` (Bash mode): both are a way the field reads what is typed.
  const banner = chat.note ? (
    <p className="fg-cc-composer__bash" role="status">
      <DocTextIcon size={13} weight="semibold" aria-hidden />
      <span className="fg-cc-composer__bash-label">Memory note</span>
      <span className="fg-cc-composer__bash-hint">Claude adds this to the project's CLAUDE.md</span>
    </p>
  ) : undefined;

  /** The cursor behind the last word, and that word in view (a browser puts it before the first). */
  const toEnd = (focus = false) =>
    requestAnimationFrame(() => {
      const f = field.current;
      if (!f) return;
      if (focus) f.focus({ preventScroll: true });
      f.setSelectionRange(f.value.length, f.value.length);
      f.scrollTop = f.scrollHeight;
    });
  // A draft that was kept goes on where it stopped.
  useEffect(() => {
    if (chat.text) toEnd();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  /** The last thing used in the bar was a pointer, not the Tab key. */
  const byHand = useRef(false);

  // A card never takes the keys, and it leaves none behind: what had them may be gone with the bar's
  // row (a pill, the microphone) or with the answered card. Then they are the field's.
  const wasAsking = useRef(asking);
  useEffect(() => {
    const was = wasAsking.current;
    wasAsking.current = asking;
    if (was === asking || !keys || phone) return;
    const a = document.activeElement;
    const bar = field.current?.closest(".cc-composer");
    if (!a || a === document.body || (bar?.contains(a) && !a.closest(".fg-ask"))) field.current?.focus({ preventScroll: true });
  }, [asking, keys, phone, field]);
  // Every pane keeps its composer: the keys follow the pane that takes the keyboard (and come
  // back to it with its tab or workspace).
  const wasKeys = useRef(keys);
  useEffect(() => {
    const field_ = field.current;
    // (Not out of the card's own field, which the same click may have chosen.)
    if (keys && !wasKeys.current && !phone && field_ && !keysTaken() && !isThere(field_) && !document.activeElement?.closest(".fg-ask")) field_.focus({ preventScroll: true });
    if (!keys && field_ && document.activeElement === field_) field_.blur();
    wasKeys.current = keys;
  }, [keys, phone, field]);

  // They come back into the field once they have left the CLI's queue: in both places they would go out twice.
  const taking = useRef(false);
  const takeBack = () => {
    if (asking) return say("Answer Claude first, then take it back.");
    if (taking.current) return;
    taking.current = true;
    const list = chat.queued;
    const left = guarded(client) ? client.cvAction(sid, { k: "take_back" }) : runKeys(client, sid, takeBackKeys(list.map((q) => q.text)));
    typing.current = left.catch(() => {});
    left
      .then(() => (chat.takeBack(list), field.current?.focus()), refused)
      .finally(() => void (taking.current = false));
  };
  const queue = chat.queued.map((q, i) => (
    <span key={q.id} className="cc-queued">
      <span className="cc-queued__text">{q.words?.trim() || (q.files as { name: string }[] | undefined)?.map((f) => f.name).join(", ") || readable(bare(q.text))}</span>
      {i === 0 && busy && (
        // A narrow row keeps its room for the message: the arrow alone says "send".
        <ComposerPill size="sm" ghost chevron={false} aria-label="Send now" icon={narrow ? <ArrowUpIcon size={14} /> : undefined} onClick={() => void act(client, sid, live, { k: "send_queued_now" }, [{ write: SEND_NOW }]).catch(refused)}>
          {narrow ? null : "Send now"}
        </ComposerPill>
      )}
    </span>
  ));

  /** While Claude asks, words in the field go out by a button that says what they do. */
  const reply = asking && has ? gate.reply : undefined;
  const [preview, setPreview] = useState<string | null>(null);
  /** A chip opens: a pasted text goes back into the field, a picture is shown large. */
  const openChip = (id: string) => {
    const c = chat.chips.find((x) => x.id === id);
    if (c?.text !== undefined) (chat.unfold(c.id), toEnd(true));
    else if (c?.url) setPreview(c.id);
  };
  const asked = useRef(confirm);
  if (confirm) asked.current = confirm;
  const shownChip = preview ? chat.chips.find((c) => c.id === preview) : undefined;
  // (What a window says leaves with it, not before it.)
  const lastChip = useRef(shownChip);
  if (shownChip) lastChip.current = shownChip;
  const files = chat.chips.length;
  useEffect(() => {
    const strip = field.current?.closest(".cc-composer")?.querySelector<HTMLElement>(".fg-composer__attachments");
    if (!strip || !files) return;
    const more = () => {
      const left = strip.scrollWidth - strip.clientWidth - strip.scrollLeft;
      const at = [strip.scrollLeft > 1 && "start", left > 1 && "end"].filter(Boolean).join(" ");
      if (at) strip.dataset.more = at;
      else delete strip.dataset.more;
    };
    // A wheel that only turns up and down moves the strip too.
    const wheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaY) <= Math.abs(e.deltaX) || strip.scrollWidth <= strip.clientWidth) return;
      e.preventDefault();
      strip.scrollLeft += e.deltaY;
    };
    strip.scrollLeft = strip.scrollWidth;
    const seen = new ResizeObserver(more);
    seen.observe(strip);
    strip.addEventListener("scroll", more, { passive: true });
    strip.addEventListener("wheel", wheel, { passive: false });
    return () => (seen.disconnect(), strip.removeEventListener("scroll", more), strip.removeEventListener("wheel", wheel));
  }, [files, field]);
  const alone = files > 0 && broken ? "Try the file again or remove it" : files > 0 && !chat.uploading ? `Say something about ${files === 1 ? "it" : "them"}, or press Enter to send` : undefined;
  const short = (gate.placeholder && inBrief(gate.placeholder)) ?? (resets ? `Limit resets ${resets}` : "Reply");
  const placeholder = ((dict.phase === "recording" ? "Speak, then press the microphone again" : undefined) ?? gate.placeholder ?? alone ?? (empty ? "Message Claude" : busy ? "Queue another message" : resets ? `Reply when the limit resets, ${resets}` : "Reply to Claude"));

  return (
    <div
      className={focused ? "cc-composer" : "cc-composer cc-composer--rest"}
      data-loading={loading ? "" : undefined}
      data-reply={reply ? "" : undefined}
      // The whole bar is the field: a press on the glass or on one of its buttons leaves the cursor in it.
      onMouseDown={(e) => {
        const t = e.target as HTMLElement;
        const glass = t.matches(".fg-composer__field, .fg-composer__text, .fg-composer__trailing");
        const button = t.closest("button");
        // (What a pill opened is drawn elsewhere; the card's buttons are its own.)
        if (!e.currentTarget.contains(t) || !(glass || (button && !button.closest(".fg-ask")))) return;
        e.preventDefault();
        // A finger on a button does not call the keyboard; one that is up stays.
        if (glass || !phone) field.current?.focus({ preventScroll: true });
      }}
      onPointerDownCapture={() => void (byHand.current = true)}
      onKeyDownCapture={(e) => void (e.key === "Tab" && (byHand.current = false))}
      // A panel gives the focus back to its pill. Opened by hand, it belongs to the words.
      onFocus={(e) => {
        const t = e.target as HTMLElement;
        if (byHand.current && !phone && e.currentTarget.contains(t) && t.matches("button") && !t.closest(".fg-ask")) field.current?.focus({ preventScroll: true });
      }}
      onPasteCapture={(e) => {
        // Files in the clipboard are the composer's own paste; this is the shell's clipboard image.
        if (filesOf(e.clipboardData).length) return;
        const pasted = e.clipboardData.getData("text/plain");
        if (!asking && isLong(pasted)) {
          e.preventDefault();
          return chat.addPaste(pasted);
        }
        const got = pastedImages(e, platform.readClipboardImage);
        if (got) void got.then((f) => f.length && chat.addFiles(f));
      }}
    >
      <ClaudeCodeComposer
        ref={field}
        aria-label="Message Claude"
        value={chat.text}
        onValueChange={chat.setText}
        onSubmit={onSubmit}
        // Pictures alone are a message too.
        canSend={has}
        state={asking ? "waiting-for-approval" : busy ? "busy" : "idle"}
        onInterrupt={stop}
        gate={gate.node}
        autoFocus={keys && !phone && !keysTaken()}
        light
        look="accent"
        placeholder={narrow && !empty ? short : placeholder}
        compactPlaceholder={short}
        banner={banner}
        // commands and files
        commands={commandList}
        onCommand={onCommand}
        mentions={(query) =>
          client
            .req<string[]>({ m: "cv_files", p: { sid, query } })
            .then((files) => files.map((f) => ({ value: f, label: f.split("/").filter(Boolean).pop() ?? f, description: f.includes("/") ? f.slice(0, f.lastIndexOf("/")) : undefined })))
            .catch(() => [])
        }
        onBashCommand={onBash}
        // mode, model, effort, fast
        modes={modes}
        permissionMode={switching ?? meta.mode ?? "default"}
        onPermissionModeChange={(m) => void setMode(m)}
        modeShortcut={null}
        onKeyDown={onKeyDown}
        models={models}
        model={model}
        onModelChange={setModel}
        efforts={efforts}
        effort={effort}
        onEffortChange={setEffort}
        {...(fastNow !== null ? { fast, onFastChange: setFast } : {})}
        advisors={ADVISORS}
        advisor={advisor}
        onAdvisorChange={setAdvisor}
        ultracode={ultracode}
        onUltracodeChange={setUltracode}
        // Ctrl+B sends what runs in the foreground to the background; Ctrl+T folds the checklist.
        onBackgroundRequest={() => void act(client, sid, live, { k: "background" }, [{ write: "\x02" }]).catch(refused)}
        onTodoToggle={onTodoToggle}
        onRename={(name) => runLine(name.trim() ? `/rename ${name.trim()}` : "/rename")}
        // context, usage
        context={context}
        onCompact={(instructions) => runLine(instructions.trim() ? `/compact ${instructions.trim()}` : "/compact")}
        usage={usage}
        // attachments
        tray={tray}
        attachments={attachments}
        onAttachmentOpen={openChip}
        onAttachmentRemove={(id) => {
          chat.removeChip(id);
          if (!phone) field.current?.focus();
        }}
        onAttachmentRetry={chat.retryChip}
        onPasteFiles={chat.addFiles}
        // the queue: the CLI takes all queued messages back at once
        queue={queue}
        onQueueRemove={takeBack}
        removeQueuedLabel="Take back into the field"
        // background work
        activity={activity}
        activityOpen={activityOpen}
        onActivityOpenChange={onActivityOpenChange}
        onActivityStop={stoppable ? onActivityStop : undefined}
        onActivityOpen={onActivityOpen}
        activityProps={OPENS}
        // rewind
        checkpoints={checkpoints}
        rewindOpen={chat.rewindOpen}
        onRewindOpenChange={chat.setRewindOpen}
        onRewind={onRewind}
        footerEnd={
          <>
            {/* Dictation says itself where the run does: a line over the bar would move everything. */}
            {hears ? <span role="status" className="cc-run cc-hears" data-on={dict.phase === "recording" || undefined}>{hears}</span> : <RunNote />}
            {/* Always there: a second thought is dictated into a draft or while Claude works (the kit's own microphone gives its place to Send). */}
            <ComposerPill className="cc-mic" size="sm" ghost chevron={false} tone={dict.phase === "recording" ? "danger" : "neutral"} aria-label={hearing ? "Stop dictating" : "Dictate"} aria-pressed={hearing} disabled={dict.phase === "writing"} icon={<MicIcon size={15} />} onClick={dict.toggle} />
            {reply && (
              <Button className="cc-reply" size="sm" variant="soft" onClick={() => onSubmit(chat.text, true)}>
                {reply}
                {enterAnswers && !phone && <span className="cc-reply__key">↩</span>}
              </Button>
            )}
          </>
        }
      />

      <Dialog
        open={confirm !== null}
        onOpenChange={(open) => !open && setConfirm(null)}
        role="alertdialog"
        size="sm"
        title={asked.current ? `/${asked.current.c.name}` : undefined}
        description={asked.current?.c.confirm}
        actions={inOrder(
          { label: "Run it", variant: "destructive", onClick: () => confirm && (chat.setText(""), runLine(confirm.line, confirm.c)) },
          { label: "Cancel" },
        )}
      />

      <Dialog open={shownChip !== undefined} onOpenChange={(open) => !open && setPreview(null)} size="lg" title={lastChip.current?.name} closeButton>
        {lastChip.current && <img className="cc-preview" src={lastChip.current.url} alt={lastChip.current.name} />}
      </Dialog>

      <input ref={photos} type="file" accept="image/*" multiple hidden onChange={(e) => (pick(e.target.files), (e.target.value = ""))} />
      <input ref={camera} type="file" accept="image/*" capture="environment" hidden onChange={(e) => (pick(e.target.files), (e.target.value = ""))} />
      <input ref={anyFile} type="file" multiple hidden onChange={(e) => (pick(e.target.files), (e.target.value = ""))} />
    </div>
  );
});

/** Whatever has something to show opens from the list: an agent its transcript, a shell and a monitor what they write. */
const OPENS = { canOpen: (i: { kind: string }) => i.kind !== "loop" && i.kind !== "goal", labels: { hintOpen: "Open" } };

/** More than anyone reads in a field: a log, a file, a stack trace. */
const isLong = (t: string) => t.length > 3000 || t.split("\n", 31).length > 30;

const NO_HISTORY: { entries: Entry[]; past: Past } = { entries: [], past: NO_PAST };

/** The owner's messages, those that left memory included. */
function prompts(entries: Entry[], past: Past) {
  const ids = new Set(past.prompts.map((m) => m.id));
  return [...past.prompts, ...entries.flatMap((e) => (e.t === "user" && !ids.has(e.m.id) ? [e.m] : []))];
}
