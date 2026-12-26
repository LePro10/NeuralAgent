/**
 * What the CLI asks right now, as ONE Gate for the composer's `gate` slot: a permission, a
 * question (AskUserQuestion), a plan approval, or any other menu. It has no surface of its own:
 * it grows out of the composer's glass, and the answer becomes a one-line receipt in the
 * transcript. Answers go through `act` (the daemon's `CvAction` when it plays them, else the
 * client types the keys), exactly as the menu on the CLI's screen expects them.
 *
 * Questions are one card: every one of them is chosen here, in any order, and the daemon plays the
 * answers into the CLI's dialog when they are sent. Without that (an older daemon, a dialog someone
 * already works on in the terminal) the Gate mirrors the CLI: one question at a time, a tick toggles
 * there. A message sent from the composer while it waits is the reason to deny, the feedback on a
 * plan or the typed answer (`send`).
 *
 * A yes is a fresh, deliberate act on the request it was given for: `AskGuard` arms the card once
 * it can have been read, `identityOf` names the request, and the daemon compares that name with the
 * dialog the CLI shows at that moment. An answer it refuses brings the card back, and the words.
 */
import type { CvAnswer, CvMeta, CvOption, CvPrompt, CvQuestionItem } from "@neuralagent/protocol";
import { toast, useYesFirst } from "@neuralagent/ui";
import { AgentAsk, Button, ChevronDownIcon, TerminalOutput, type AgentAskProps, type AskPermissionAnswer, type AskPlanAnswer, type AskQuestionAnswer } from "fluid-goo";
import { useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import { useClient } from "../../lib/store";
import { Exact, ExactInput } from "../ask/Exact";
import { hides, openLinks, plainExact } from "../ask/exactText";
import { identityOf } from "../ask/identity";
import { AskExtra, type Extra } from "../ask/AskExtra";
import { AskRoom } from "../ask/AskRoom";
import { useAskGuard, type GuardHandle, type GuardOptions } from "../ask/useAskGuard";
import { act, guarded, pressKey, runKeys, serverActions, takeRewind } from "./actions";
import { askTitle, believed, fitsPlan, gatePlaceholder, gateReply, KEEP, menuView, type MenuView, parseTitle, permissionView, planView, type PlanView, requestView, reviewView, sendWhileAsking, type RequestView, type PermissionView, type SendWhileAsking } from "./asks";
import { useRel } from "./cwd";
import { Markdown } from "./Markdown";
import { currentQuestion, denyKeys, freeTextKeys, NEXT_TAB, pickKeys, planFeedbackKeys, planText, promptKind, questionsOf, screenOptions } from "./promptState";
import { rememberReceipt } from "./receipts";
import { EditBody } from "./tools";
import { planTitle } from "./transcriptData";
import type { Use } from "./toolText";

/** An answer the daemon refused did not go out: that is news, not an error. */
const fail = (e: unknown): void => void toast(e instanceof Error ? e.message : "That did not work. Try again.", { tone: (e as { code?: string })?.code === "conflict" ? "neutral" : "danger" });

/** The change behind a permission request, one tap away on a phone. It opens upwards: the answers stay where the thumb is. */
function Change({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <div className="cc-change" data-free>
      {open && <div id={id}>{children}</div>}
      <Button size="sm" variant="plain" aria-expanded={open} aria-controls={open ? id : undefined} trailingIcon={<ChevronDownIcon size={12} weight="semibold" />} onClick={() => setOpen((o) => !o)}>
        {open ? "Hide the change" : "View the change"}
      </Button>
    </div>
  );
}

/** One request on the glass, guarded (`useAskGuard.ts`): it never takes the focus by itself. */
function Ask({ guard, extra, ...props }: { guard: GuardOptions; extra?: Extra } & AgentAskProps) {
  const g = useAskGuard(guard);
  const card = useYesFirst<HTMLDivElement>();
  const guarded = g.props.ref;
  const ref = useCallback((el: HTMLDivElement | null) => ((card.current = el), guarded(el)), [card, guarded]);
  return (
    <>
      <AgentAsk autoFocus={false} {...props} {...g.props} ref={ref} />
      {extra && <AskExtra actions={g.actions} extra={extra} />}
      <AskRoom guard={g} />
    </>
  );
}

/** What was chosen on the card, in the CLI's labels. */
function cvAnswer(q: CvQuestionItem, a: AskQuestionAnswer["answers"][number] | undefined): CvAnswer {
  const ids = a?.value == null ? [] : Array.isArray(a.value) ? a.value : [a.value];
  const labels = ids.flatMap((id) => q.options[Number(id)]?.label ?? []);
  const other = a?.text?.trim();
  return { labels: other && !q.multi_select ? [] : labels, ...(other ? { other } : {}) };
}

export interface GateInput {
  sid: string;
  prompt: CvPrompt | null;
  /** The tool call waiting for this answer, if any. */
  pending: Use | null;
  /** Touch: the keyboard stays down while it asks, a diff is one tap away. */
  phone: boolean;
  /** This view has the keyboard: ⌘↩ answers here. */
  focused: boolean;
  /** Words stand in the message field: ⌘↩ would not say what it means, so it is off. */
  words: boolean;
  /** The message field: letters typed on the card go there. */
  field: RefObject<HTMLTextAreaElement | null>;
  meta?: CvMeta;
}

export interface Gate {
  /** The request that stands there; another one, another id. */
  id: string | null;
  /** The ask, for the composer's `gate` slot; undefined when nothing is asked. */
  node: ReactNode | undefined;
  /** What the field says while the ask waits. */
  placeholder: string | undefined;
  /** What sending the field's words would do, as a button says it ("Deny with this"). */
  reply: string | undefined;
  /**
   * A message sent from the composer while the ask waits: it goes out as the answer. Rejects when
   * the answer did not land (the words belong back in the field). Null: not now (the card has only
   * just appeared), or this ask cannot take a message; the text stays where it is.
   */
  send: (text: string) => Promise<void> | null;
  /** Escape in the field: the ask is dismissed. */
  dismiss: () => void;
  /** The card stands long enough for a key meant for it. */
  may: () => boolean;
}

/** A title or a label with what a screen would hide pointed out. */
const said = (text: string): ReactNode => (hides(text) ? <Exact text={text} /> : text);

const NO_GATE: Gate = { id: null, node: undefined, placeholder: undefined, reply: undefined, send: () => null, dismiss: () => {}, may: () => true };

/** The card scrolls, and says so: nothing in it is folded. */
const ALL = 100_000;

/** The request is longer than what the daemon could read, or it cannot tell which one this is. */
const CUT = <strong className="na-ask-cut">The app may not show all of this. Open the terminal to read the whole request.</strong>;

export function useGate({ sid, prompt: raw, pending: newest, phone, focused, words, field, meta }: GateInput): Gate {
  const client = useClient();
  const rel = useRel();
  const live = serverActions(meta);
  const guard = guarded(client);
  const { prompt, pending } = useMemo(() => (raw && !guard ? believed(raw, newest) : { prompt: raw, pending: null }), [raw, guard, newest]);
  /** One answer per prompt on screen: a second tap while the CLI moves on sends nothing. */
  const sent = useRef<string | null>(null);
  const { ask, key } = useMemo(() => (prompt ? identityOf(prompt, guard) : { ask: null, key: null }), [prompt, guard]);

  // An answered ask leaves at once (its receipt is in the transcript) instead of standing there,
  // still tappable, until the CLI has moved on. Should the answer not take, it is back after a moment.
  const [gone, setGone] = useState<string | null>(null);
  const back = useCallback((k: string) => {
    if (sent.current === k) sent.current = null;
    setGone((g) => (g === k ? null : g));
  }, []);
  useEffect(() => {
    if (gone === null) return;
    const t = setTimeout(() => back(gone), 4000);
    return () => clearTimeout(t);
  }, [gone, back]);
  // Nothing is asked any more: what comes next is a new request, even with the same words.
  useEffect(() => {
    if (!prompt && sent.current !== null) back(sent.current);
  }, [prompt, back]);

  // The restore menu of a rewind the owner already chose in the app: answer it, show nothing.
  const [skip, setSkip] = useState<CvPrompt | null>(null);
  useEffect(() => {
    if (!prompt) return;
    const n = takeRewind(sid, prompt.options);
    if (!n) return;
    setSkip(prompt);
    void act(client, sid, live, { k: "answer", n, ...(prompt.id ? { prompt_id: prompt.id } : {}) }, [{ write: n }]).catch(() => setSkip(null));
  }, [client, sid, prompt, live]);

  const kind = prompt ? promptKind(prompt, pending) : null;
  const perm = useMemo(() => (prompt && kind === "permission" ? permissionView(prompt, prompt.tool ? null : pending, rel) : null), [prompt, kind, pending, rel]);
  const handle = useRef<GuardHandle | null>(null);
  const focusField = useCallback(() => field.current, [field]);
  const guardOf: GuardOptions = { field: focusField, keys: focused && !phone, words, handle };
  if (!prompt || !kind || key === null || skip === prompt || gone === key || gone === ask) return NO_GATE;

  // `prompt_id`: the request the card shows, so the daemon refuses the answer when the terminal
  // asks something else by now.
  const answer = (o: Pick<CvOption, "n" | "nav">, text?: string): Promise<void> =>
    act(client, sid, live, { k: "answer", n: o.n, ...(o.nav != null ? { nav: o.nav } : {}), ...(text ? { text } : {}), ...(prompt.id ? { prompt_id: prompt.id } : {}) }, text ? freeTextKeys(o.n, text) : pickKeys(o));
  /** `id`: what leaves with the answer (a whole question, or this tab of it). Rejects when the answer did not land: the card is back. */
  const once = (run: () => Promise<unknown>, id: string = key): Promise<void> | null => {
    if (sent.current !== null && (sent.current === key || sent.current === ask)) return null;
    sent.current = id;
    setGone(id);
    return run().then(
      // The daemon answers once the CLI took it. The same request a second later was not answered.
      () => void (guard && setTimeout(() => back(id), 1200)),
      (e: unknown) => {
        back(id);
        fail(e);
        throw e;
      },
    );
  };
  /** From a button: there are no words to give back. */
  const tap = (p: Promise<void> | null): void => void p?.catch(() => {});
  /** Words from the field: only when the card has been there long enough to be meant. */
  const typed = (go: () => Promise<void> | null) => (handle.current?.may() ? go() : null);
  /** Words that say no count also where the request cannot be read whole. */
  const refused = (go: () => Promise<void> | null) => (handle.current?.mayRefuse() ? go() : null);
  const opt = (n: string) => prompt.options.find((o) => o.n === n) ?? { n };
  const escape = () => act(client, sid, live, { k: "interrupt", prompt_id: prompt.id ?? "" }, [{ write: "\x1b" }]);
  const dismiss = () => tap(once(escape, ask!));
  const out = { id: key, may: () => handle.current?.may() ?? false, dismiss: () => void (handle.current?.mayRefuse() && dismiss()) };
  const how: SendWhileAsking = sendWhileAsking(kind === "permission" && !perm ? "menu" : kind, prompt);
  const placeholder = gatePlaceholder(how);
  const reply = gateReply(how);

  /** The options as they are, one to choose and send. Nothing is chosen before somebody chose it. */
  const menuAnswers = (menu: MenuView) => ({
    options: menu.options.map((o) => ({ id: String(o.index), label: said(o.label), description: o.description ? said(o.description) : undefined })),
    selection: "single" as const,
    defaultValue: null,
    allowText: menu.free ? ("other" as const) : (false as const),
    otherId: menu.free ? String(menu.free.index) : undefined,
    otherLabel: menu.free?.label,
    onAnswer: (a: AskQuestionAnswer) => {
      const one = a.answers[0];
      const id = typeof one?.value === "string" ? one.value : null;
      const text = one?.text.trim();
      if (menu.free && text && (id === null || id === String(menu.free.index))) return tap(once(() => answer(prompt.options[menu.free!.index]!, text)));
      if (id !== null) tap(once(() => answer(prompt.options[Number(id)]!)));
    },
    onSkip: dismiss,
    skipLabel: "Cancel",
  });

  // ── permission ──
  if (kind === "permission" && perm) {
    /** The step in the conversation says at once how it was answered. */
    const noted = (took: Promise<void> | null, scope: string | null) => {
      const id = prompt.tool?.tool_use_id ?? pending?.id;
      if (!id || !took) return took;
      rememberReceipt(id, { scope });
      return took.catch((e: unknown) => {
        rememberReceipt(id, null);
        throw e;
      });
    };
    const deny = (reason: string) => {
      if (!perm.deny) return once(escape);
      // The daemon types the reason where the CLI takes it; the client says no and sends the reason.
      if (live || !reason) return once(() => answer(opt(perm.deny!), reason || undefined));
      return once(() => runKeys(client, sid, denyKeys(perm.deny!, reason, perm.denyFree)));
    };
    const onAnswer = (verdict: "allow" | "deny", also: string | null) => {
      if (verdict === "deny") return tap(noted(deny(""), null));
      const scope = perm.always.find((x) => x.value === also);
      tap(noted(once(() => answer(opt(scope?.value ?? perm.allow))), scope?.short ?? "once"));
    };
    return {
      ...out,
      node: <PermissionGate key={key} id={key} v={perm} cut={prompt.cut === true} phone={phone} guard={guardOf} onAnswer={onAnswer} />,
      placeholder,
      reply,
      send: (text) => (perm.deny ? refused(() => noted(deny(text), null)) : null),
    };
  }

  // ── plan approval ──
  if (kind === "plan") {
    const theirs = newest?.name === "ExitPlanMode" && fitsPlan(prompt, planText(prompt, newest)) ? newest : null;
    const plan = openLinks(plainExact(planText(prompt, theirs)));
    const view = planView(prompt);
    const free = screenOptions(prompt).find((o) => o.free);
    const feedback = (text: string) => {
      const no = prompt.options.find((o) => KEEP.test(o.label.trim()))?.n;
      if (live && (free?.n ?? no)) return once(() => answer(opt((free?.n ?? no)!), text));
      const steps = planFeedbackKeys(prompt, text);
      return steps ? once(() => runKeys(client, sid, steps)) : null;
    };
    const own = plan ? plan.replace(/^\s*#+\s.*\n+/, "") || plan : "";
    // An option the plan card has no words for: all of them stand there as the CLI wrote them.
    if (!view)
      return {
        ...out,
        node: (
          <Ask
            key={key}
            guard={guardOf}
            presentation="gate"
            data-ask="plan"
            numberKeys={false}
            title={plan ? planTitle(plan) : "Claude has a plan"}
            context={plan ? <Markdown text={own} compact /> : <>{plainExact(prompt.title)}{CUT}</>}
            {...menuAnswers(menuView(prompt))}
          />
        ),
        placeholder,
        reply,
        send: (text) => refused(() => feedback(text)),
      };
    const onChoice = (choice: AskPlanAnswer["choice"]) => {
      const n = view.options[choice];
      if (n) tap(once(() => answer(opt(n))));
      else if (choice === "keep-planning") dismiss();
    };
    return {
      ...out,
      node: (
        <PlanGate
          key={key}
          guard={guardOf}
          // The plan's own first heading is its title: said once.
          title={plan ? planTitle(plan) : undefined}
          plan={own || `${plainExact(prompt.title)}\n\n**This is what the terminal shows. A long plan has more above.**`}
          view={view}
          onChoice={onChoice}
        />
      ),
      placeholder,
      reply,
      send: (text) => refused(() => feedback(text)),
    };
  }

  // ── questions (AskUserQuestion), answered in one go ──
  const asked = prompt.question?.questions;
  if (kind === "question" && live && asked?.length && !prompt.question!.tab) {
    const reply = (answers: CvAnswer[]) => once(() => act(client, sid, live, { k: "answer_question", answers, ...(prompt.id ? { prompt_id: prompt.id } : {}) }, []), ask!);
    const options = asked.map((q) => q.options.map((o, i) => ({ id: String(i), label: said(o.label), description: o.description ? said(o.description) : undefined })));
    const one = asked.length === 1;
    const first = asked[0]!;
    return {
      ...out,
      node: (
        <Ask
          key={key}
          guard={guardOf}
          presentation="gate"
          data-ask="question"
          numberKeys={false}
          {...(one
            ? { title: said(first.question), eyebrow: first.header ? plainExact(first.header) : undefined, options: options[0], selection: first.multi_select ? ("multiple" as const) : ("single" as const), // An own answer to one question is what the message field is for; beside ticks it is one of them.
                allowText: first.multi_select ? ("other" as const) : (false as const) }
            : { questions: asked.map((q, i) => ({ header: q.header ? plainExact(q.header) : undefined, title: said(q.question), options: options[i], selection: q.multi_select ? ("multiple" as const) : ("single" as const), allowText: "other" as const })) })}
          onSkip={dismiss}
          skipLabel="Cancel"
          onAnswer={(a: AskQuestionAnswer) => tap(reply(asked.map((q, i) => cvAnswer(q, a.answers[i]))))}
        />
      ),
      placeholder: one ? "Type your own answer" : "Or answer in your own words",
      reply: "Answer with this",
      // One question: the words are its answer. Several: they answer all of them, so the dialog goes and Claude reads the message.
      send: (text) => typed(() => (one ? reply([{ labels: [], other: text }]) : once(() => escape().then(() => runKeys(client, sid, [{ wait: guard ? 0 : 450 }, { prompt: text }])), ask!))),
    };
  }

  // ── a question the CLI shows now, one at a time ──
  if (kind === "question") {
    const qs = questionsOf(pending, prompt);
    const tab = currentQuestion(qs, prompt);
    const q = qs[tab];
    const opts = screenOptions(prompt).map((o, index) => ({ ...o, index }));
    const free = opts.find((o) => o.free) ?? null;
    const shown = opts.filter((o) => !o.free);
    const desc = (label: string) => q?.options.find((o) => o.label.toLowerCase() === label.toLowerCase())?.description;
    const multi = q?.multiSelect ?? opts.some((o) => o.checked !== undefined);
    const last = tab >= qs.length - 1;
    const title = q?.question || prompt.title.split("\n").find((l) => /\?\s*$/.test(l.trim()))?.trim() || "Claude has a question";
    const eyebrow = qs.length > 1 ? [`Question ${tab + 1} of ${qs.length}`, q?.header].filter(Boolean).join(" · ") : q?.header;
    const common = {
      presentation: "gate" as const,
      "data-ask": "question",
      numberKeys: false,
      title: said(title),
      eyebrow: eyebrow && plainExact(eyebrow),
      options: shown.map((o) => ({ id: String(o.index), label: said(o.label), description: said(o.description ?? desc(o.label) ?? "") || undefined })),
      allowText: free ? ("other" as const) : false,
      otherId: free ? String(free.index) : undefined,
      onSkip: dismiss,
      skipLabel: "Cancel",
    };
    const typedAnswer = (text: string) => (free ? once(() => answer(prompt.options[free.index]!, text)) : null);
    const send = (text: string) => typed(() => typedAnswer(text));
    if (multi) {
      // Ticks toggle on the CLI as they are made; Submit moves on to the next question or the review.
      const checked = shown.filter((o) => o.checked).map((o) => String(o.index));
      return {
        ...out,
        node: (
          <Ask
            key={key}
            guard={guardOf}
            {...common}
            selection="multiple"
            value={checked}
            onValueChange={(next) => {
              const ids = Array.isArray(next) ? next : [];
              const flip = ids.find((id) => !checked.includes(id)) ?? checked.find((id) => !ids.includes(id));
              if (flip && flip !== common.otherId) answer(prompt.options[Number(flip)]!).catch(fail);
            }}
            submitLabel={last ? "Review answers" : "Next question"}
            onAnswer={(a: AskQuestionAnswer) => {
              const text = a.answers[0]?.text.trim();
              if (free && text) return tap(typedAnswer(text));
              tap(once(() => pressKey(client, sid, NEXT_TAB, prompt.id)));
            }}
          />
        ),
        placeholder,
        reply,
        send,
      };
    }
    return {
      ...out,
      node: (
        <Ask
          key={key}
          guard={guardOf}
          {...common}
          selection="single"
          onAnswer={(a: AskQuestionAnswer) => {
            const one = a.answers[0];
            const id = typeof one?.value === "string" ? one.value : null;
            const text = one?.text.trim();
            if (free && text && (id === null || id === String(free.index))) return tap(typedAnswer(text));
            if (id !== null) tap(once(() => answer(prompt.options[Number(id)]!)));
          }}
        />
      ),
      placeholder,
      reply,
      send,
    };
  }

  // ── any other menu (confirm, the review step, CLI dialogs): its options in the CLI's words ──
  const review = kind === "review" ? reviewView(prompt) : null;
  if (review)
    return {
      ...out,
      node: (
        <Ask
          key={key}
          guard={guardOf}
          presentation="gate"
          kind="permission"
          data-ask="review"
          tool="your answers"
          title="Review your answers"
          detail={
            review.answers.length || prompt.cut ? (
              <>
                <dl className="cc-review">
                  {review.answers.map((a, i) => (
                    <div key={i}>
                      <dt>{said(a.question)}</dt>
                      <dd>{a.answer ? said(a.answer) : "No answer"}</dd>
                    </div>
                  ))}
                </dl>
                {prompt.cut && CUT}
              </>
            ) : undefined
          }
          reason={review.notes.length ? said(review.notes.join("\n")) : undefined}
          allowLabel="Submit answers"
          denyLabel="Cancel"
          onAnswer={(a: AskPermissionAnswer) => (a.verdict === "deny" ? dismiss() : tap(once(() => answer(opt(review.submit)))))}
        />
      ),
      placeholder: undefined,
      reply: undefined,
      send: () => null,
    };
  const menu = menuView(prompt);
  const ids = menu.options.map((o) => ({ id: String(o.index), label: said(o.label), description: o.description }));
  const boxed = menu.context ? <TerminalOutput text={plainExact(menu.context)} maxLines={ALL} wrap /> : undefined;
  const context =
    menu.notes.length || prompt.cut ? (
      <>
        {menu.notes.map((l, i) => (
          <p key={i}>
            {said(l)}
          </p>
        ))}
        {boxed}
        {prompt.cut && CUT}
      </>
    ) : (
      boxed
    );
  if (menu.checks) {
    const checked = menu.options.filter((o) => o.checked).map((o) => String(o.index));
    return {
      ...out,
      node: (
        <Ask
          key={key}
          guard={guardOf}
          presentation="gate"
          data-ask="menu"
          numberKeys={false}
          title={said(menu.title)}
          context={context}
          options={ids}
          selection="multiple"
          value={checked}
          onValueChange={(next) => {
            const now = Array.isArray(next) ? next : [];
            const flip = now.find((id) => !checked.includes(id)) ?? checked.find((id) => !now.includes(id));
            if (flip) answer(prompt.options[Number(flip)]!).catch(fail);
          }}
          submitLabel="Confirm"
          onAnswer={() => tap(once(() => pressKey(client, sid, "\r", prompt.id)))}
          onSkip={dismiss}
          skipLabel="Cancel"
        />
      ),
      placeholder: undefined,
      reply: undefined,
      send: () => null,
    };
  }
  // A permission whose options are not a plain yes or no: the request itself, and the CLI's words under it.
  const request = kind === "permission" ? requestView(prompt, prompt.tool ? null : pending, rel) : null;
  const { header, question } = parseTitle(prompt.title);
  return {
    ...out,
    node: (
      <Ask
        key={key}
        guard={guardOf}
        presentation="gate"
        data-ask="menu"
        numberKeys={false}
        title={said(request ? question || header : menu.title)}
        eyebrow={request ? [request.agent, header].filter(Boolean).join(" · ") : undefined}
        context={request ? <RequestBody id={key} v={request} cut={prompt.cut === true} phone={phone} /> : context}
        {...menuAnswers(menu)}
      />
    ),
    placeholder: undefined,
    reply: undefined,
    send: () => null,
  };
}

/** The exact thing in the well; an edit's change sits under it (one tap away on a phone). */
function useBody(id: string, v: RequestView, phone: boolean): ReactNode {
  // (The id is the request's: a diff is worked out once per id.)
  const use = useMemo((): Use | null => (v.edit ? { k: "tool_use", id: `gate:${id}`, name: v.edit.name, input: v.edit.input } : null), [v.edit, id]);
  const diff = use ? <EditBody use={use} exact /> : null;
  const body = diff ? phone ? <Change>{diff}</Change> : diff : v.boxed ? <TerminalOutput text={plainExact(v.boxed)} maxLines={ALL} wrap /> : null;
  return v.input || body ? (
    <>
      {v.input && <ExactInput text={v.input} runs={v.runs} />}
      {body}
    </>
  ) : undefined;
}

export function RequestBody({ id, v, cut, phone }: { id: string; v: RequestView; cut: boolean; phone: boolean }) {
  return (
    <>
      <div className="fg-ask__well">{useBody(id, v, phone)}</div>
      {v.reason}
      {cut && CUT}
    </>
  );
}

/** The plan, and how to go on: nothing checked means every edit is approved by hand. */
function PlanGate({ guard, title, plan, view, onChoice }: { guard: GuardOptions; title?: string; plan: string; view: PlanView; onChoice: (c: AskPlanAnswer["choice"]) => void }) {
  const [on, setOn] = useState<readonly string[]>([]);
  const extra: Extra = {
    label: "Plan options",
    rows: [{ value: "auto", label: view.auto ? "Use auto mode" : "Auto-accept edits" }, ...(view.clear ? [{ value: "clear", label: "Clear context first" }] : [])],
    on,
    // (The CLI clears the context only together with accepted edits: the two go together here, too.)
    toggle: (x) => setOn(x === "clear" ? (on.includes("clear") ? ["auto"] : ["auto", "clear"]) : on.includes("auto") ? [] : ["auto"]),
  };
  const yes = on.includes("clear") ? "clear-and-auto" : on.length ? (view.auto ? "auto" : "accept-edits") : "manual";
  return <Ask guard={guard} presentation="gate" kind="plan" data-ask="plan" title={title} plan={plan} extra={extra} onAnswer={(a: AskPlanAnswer) => onChoice(a.choice === "keep-planning" ? a.choice : yes)} />;
}

function PermissionGate({ id, v, cut, phone, guard, onAnswer }: { id: string; v: PermissionView; cut: boolean; phone: boolean; guard: GuardOptions; onAnswer: (verdict: "allow" | "deny", scope: string | null) => void }) {
  const body = useBody(id, v, phone);
  const [scope, setScope] = useState<string | null>(null);
  return (
    <Ask
      guard={guard}
      presentation="gate"
      kind="permission"
      data-ask="permission"
      tool={v.tool}
      title={askTitle(v)}
      // (the body names what it is about, in full)
      summary={
        body ? undefined : (
          <>
            {v.verb} <code>{v.target}</code>
          </>
        )
      }
      detail={body}
      reason={
        v.reason || cut ? (
          <>
            {v.reason}
            {cut && CUT}
          </>
        ) : undefined
      }
      extra={{ label: "Always allow", rows: v.always.map((o) => ({ value: o.value, label: said(o.label) })), on: scope === null ? [] : [scope], toggle: (x) => setScope(x === scope ? null : x) }}
      onAnswer={(a: AskPermissionAnswer) => onAnswer(a.verdict, scope)}
    />
  );
}
