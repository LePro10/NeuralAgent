/**
 * What the CLI asks right now, as ONE Gate for the composer's `gate` slot: a permission, a
 * question (AskUserQuestion), a plan approval, or any other menu. It has no surface of its own:
 * it grows out of the composer's glass, and the answer becomes a one-line receipt in the
 * transcript. Answers go through `act` (the daemon's `CvAction` when it plays them, else the
 * client types the keys), exactly as the menu on the CLI's screen expects them.
 *
 * The Gate mirrors the CLI: one question on screen at a time, a tick toggles on the CLI, and a
 * message sent from the composer while it waits is the reason to deny, the feedback on a plan
 * or the typed answer (`send`).
 */
import type { CvMeta, CvOption, CvPrompt } from "@neuralagent/protocol";
import { toast } from "@neuralagent/ui";
import { AgentAsk, Button, ChevronDownIcon, TerminalOutput, type AskPermissionAnswer, type AskPlanAnswer, type AskQuestionAnswer } from "fluid-goo";
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { useClient } from "../../lib/store";
import { act, runKeys, serverActions, takeRewind } from "./actions";
import { gatePlaceholder, menuView, permissionView, planOption, planView, sendWhileAsking, type PermissionView, type SendWhileAsking } from "./asks";
import { useRel } from "./cwd";
import { currentQuestion, denyKeys, freeTextKeys, NEXT_TAB, pickKeys, planFeedbackKeys, planText, promptKind, questionsOf, screenOptions } from "./promptState";
import { rememberReceipt } from "./receipts";
import { EditBody } from "./tools";
import { planTitle } from "./transcriptData";
import type { Use } from "./toolText";

const fail = (e: unknown): void => void toast(e instanceof Error ? e.message : "That did not work. Try again.", { tone: "danger" });

/** The change behind a permission request, one tap away on a phone. It opens upwards: the answers stay where the thumb is. */
function Change({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <div className="cc-change">
      {open && <div id={id}>{children}</div>}
      <Button size="sm" variant="plain" aria-expanded={open} aria-controls={open ? id : undefined} trailingIcon={<ChevronDownIcon size={12} weight="semibold" />} onClick={() => setOpen((o) => !o)}>
        {open ? "Hide the change" : "View the change"}
      </Button>
    </div>
  );
}

export interface GateInput {
  sid: string;
  prompt: CvPrompt | null;
  /** The tool call waiting for this answer, if any. */
  pending: Use | null;
  cwd: string;
  /** Touch: the keyboard stays down while it asks, a diff is one tap away. */
  phone: boolean;
  /** This view has the keyboard: only then the ask takes focus and number keys. */
  focused: boolean;
  meta?: CvMeta;
}

export interface Gate {
  /** The ask, for the composer's `gate` slot; undefined when nothing is asked. */
  node: ReactNode | undefined;
  /** What the field says while the ask waits. */
  placeholder: string | undefined;
  /**
   * A message sent from the composer while the ask waits. True: it went out as the answer.
   * False: this ask cannot take a message (the text stays in the field).
   */
  send: (text: string) => boolean;
}

const NO_GATE: Gate = { node: undefined, placeholder: undefined, send: () => false };

export function useGate({ sid, prompt, pending, cwd, phone, focused, meta }: GateInput): Gate {
  const client = useClient();
  const rel = useRel();
  const live = serverActions(meta);
  /** One answer per prompt on screen: a second tap while the CLI moves on sends nothing. */
  const sent = useRef<string | null>(null);
  const key = prompt ? (prompt.id ?? `${prompt.title}|${prompt.options.map((o) => o.label).join("|")}`) : null;

  // An answered ask leaves at once (its receipt is in the transcript) instead of standing there,
  // still tappable, until the CLI has moved on. Should the answer not take, it is back after a moment.
  const [gone, setGone] = useState<string | null>(null);
  useEffect(() => {
    if (gone === null) return;
    const t = setTimeout(() => {
      if (sent.current === gone) sent.current = null;
      setGone(null);
    }, 4000);
    return () => clearTimeout(t);
  }, [gone]);

  // The restore menu of a rewind the owner already chose in the app: answer it, show nothing.
  const [skip, setSkip] = useState<CvPrompt | null>(null);
  useEffect(() => {
    if (!prompt) return;
    const n = takeRewind(sid, prompt.options);
    if (!n) return;
    setSkip(prompt);
    void runKeys(client, sid, [{ write: n }]);
  }, [client, sid, prompt]);

  const kind = prompt ? promptKind(prompt, pending) : null;
  const perm = useMemo(() => (prompt && kind === "permission" ? permissionView(prompt, prompt.tool ? null : pending, rel) : null), [prompt, kind, pending, rel]);
  if (!prompt || !kind || skip === prompt || gone === key) return NO_GATE;

  // `prompt_id`: the fingerprint of the prompt on screen, so the daemon refuses the answer when the
  // terminal has moved on to another question (the refusal shows as a toast).
  const answer = (o: Pick<CvOption, "n" | "nav">, text?: string) =>
    act(client, sid, live, { k: "answer", n: o.n, ...(o.nav != null ? { nav: o.nav } : {}), ...(text ? { text } : {}), ...(prompt.id ? { prompt_id: prompt.id } : {}) }, text ? freeTextKeys(o.n, text) : pickKeys(o)).catch(fail);
  const once = (run: () => unknown) => {
    if (sent.current === key) return;
    sent.current = key;
    setGone(key);
    void run();
  };
  const opt = (n: string) => prompt.options.find((o) => o.n === n) ?? { n };
  const dismiss = () => once(() => act(client, sid, live, { k: "interrupt" }, [{ write: "\x1b" }]).catch(fail));
  const auto = focused && !phone;
  const how: SendWhileAsking = sendWhileAsking(kind === "permission" && !perm ? "menu" : kind, prompt);
  const placeholder = gatePlaceholder(how);

  // ── permission ──
  if (kind === "permission" && perm) {
    const deny = (reason: string) => {
      if (!perm.deny) return dismiss();
      // The daemon types the reason into the menu's own field; the client says no and sends the reason.
      if (live || !reason) return once(() => answer(opt(perm.deny!), reason || undefined));
      once(() => runKeys(client, sid, denyKeys(perm.deny!, reason, perm.denyFree)).catch(fail));
    };
    const onAnswer = (a: AskPermissionAnswer) => {
      if (a.verdict === "deny") return deny(a.comment ?? "");
      const scope = perm.always.find((x) => x.value === a.scope);
      const id = prompt.tool?.tool_use_id ?? pending?.id;
      if (id) rememberReceipt(id, { scope: scope?.short ?? "once" });
      once(() => answer(opt(scope?.value ?? perm.allow)));
    };
    return {
      node: <PermissionGate key={key} v={perm} cwd={cwd} phone={phone} autoFocus={auto} onAnswer={onAnswer} />,
      placeholder,
      send: (text) => (perm.deny ? (deny(text), true) : false),
    };
  }

  // ── plan approval ──
  if (kind === "plan") {
    const plan = planText(prompt, pending);
    const view = planView(prompt);
    const free = screenOptions(prompt).find((o) => o.free);
    const feedback = (text: string) => {
      const no = view.options["keep-planning"];
      if (live && (free?.n ?? no)) return once(() => answer(opt((free?.n ?? no)!), text));
      const steps = planFeedbackKeys(prompt, text);
      if (steps) once(() => runKeys(client, sid, steps).catch(fail));
    };
    const onAnswer = (a: AskPlanAnswer) => {
      if (a.choice === "keep-planning" && a.feedback?.trim()) return feedback(a.feedback.trim());
      const n = planOption(view, a.choice);
      if (n) once(() => answer(opt(n)));
      else dismiss();
    };
    return {
      node: (
        <AgentAsk
          key={key}
          presentation="gate"
          kind="plan"
          data-ask="plan"
          autoFocus={auto}
          // The plan's own first heading is its title: said once.
          title={plan ? planTitle(plan) : undefined}
          plan={plan ? plan.replace(/^\s*#+\s.*\n+/, "") || plan : prompt.title}
          autoModeAvailable={view.auto}
          offerClearContext={view.clear}
          onAnswer={onAnswer}
        />
      ),
      placeholder,
      send: (text) => (feedback(text), true),
    };
  }

  // ── a question (AskUserQuestion): the one the CLI shows now ──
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
      autoFocus: auto,
      numberKeys: focused,
      title,
      eyebrow,
      options: shown.map((o) => ({ id: String(o.index), label: o.label, description: o.description ?? desc(o.label) })),
      allowText: free ? ("other" as const) : false,
      otherId: free ? String(free.index) : undefined,
      onSkip: dismiss,
      skipLabel: "Cancel",
    };
    const typedAnswer = (text: string) => (free ? (once(() => answer(prompt.options[free.index]!, text)), true) : false);
    if (multi) {
      // Ticks toggle on the CLI as they are made; Submit moves on to the next question or the review.
      const checked = shown.filter((o) => o.checked).map((o) => String(o.index));
      return {
        node: (
          <AgentAsk
            key={key}
            {...common}
            selection="multiple"
            value={checked}
            onValueChange={(next) => {
              const ids = Array.isArray(next) ? next : [];
              const flip = ids.find((id) => !checked.includes(id)) ?? checked.find((id) => !ids.includes(id));
              if (flip && flip !== common.otherId) void answer(prompt.options[Number(flip)]!);
            }}
            submitLabel={last ? "Review answers" : "Next question"}
            onAnswer={(a: AskQuestionAnswer) => {
              const text = a.answers[0]?.text.trim();
              if (free && text) return void typedAnswer(text);
              once(() => client.write(sid, NEXT_TAB));
            }}
          />
        ),
        placeholder,
        send: typedAnswer,
      };
    }
    return {
      node: (
        <AgentAsk
          key={key}
          {...common}
          selection="single"
          defaultValue={shown.find((o) => o.selected)?.index.toString() ?? null}
          onAnswer={(a: AskQuestionAnswer) => {
            const one = a.answers[0];
            const id = typeof one?.value === "string" ? one.value : null;
            const text = one?.text.trim();
            if (free && text && (id === null || id === String(free.index))) return void typedAnswer(text);
            if (id !== null) once(() => answer(prompt.options[Number(id)]!));
          }}
        />
      ),
      placeholder,
      send: typedAnswer,
    };
  }

  // ── any other menu (confirm, the review step, CLI dialogs): its options in the CLI's words ──
  const menu = menuView(prompt);
  const ids = menu.options.map((o) => ({ id: String(o.index), label: o.label, description: o.description }));
  const context = menu.context ? <TerminalOutput text={menu.context} maxLines={8} wrap /> : undefined;
  if (menu.checks) {
    const checked = menu.options.filter((o) => o.checked).map((o) => String(o.index));
    return {
      node: (
        <AgentAsk
          key={key}
          presentation="gate"
          data-ask="menu"
          autoFocus={auto}
          numberKeys={focused}
          title={menu.title}
          context={context}
          options={ids}
          selection="multiple"
          value={checked}
          onValueChange={(next) => {
            const now = Array.isArray(next) ? next : [];
            const flip = now.find((id) => !checked.includes(id)) ?? checked.find((id) => !now.includes(id));
            if (flip) void answer(prompt.options[Number(flip)]!);
          }}
          submitLabel="Confirm"
          onAnswer={() => once(() => client.write(sid, "\r"))}
          onSkip={dismiss}
          skipLabel="Cancel"
        />
      ),
      placeholder: undefined,
      send: () => false,
    };
  }
  return {
    node: (
      <AgentAsk
        key={key}
        presentation="gate"
        data-ask="menu"
        autoFocus={auto}
        numberKeys={focused}
        title={menu.title}
        context={context}
        options={ids}
        selection="single"
        defaultValue={menu.options.find((o) => o.selected)?.index.toString() ?? null}
        allowText={menu.free ? "other" : false}
        otherId={menu.free ? String(menu.free.index) : undefined}
        otherLabel={menu.free?.label}
        onAnswer={(a: AskQuestionAnswer) => {
          const one = a.answers[0];
          const id = typeof one?.value === "string" ? one.value : null;
          const text = one?.text.trim();
          if (menu.free && text && (id === null || id === String(menu.free.index))) return once(() => answer(prompt.options[menu.free!.index]!, text));
          if (id !== null) once(() => answer(prompt.options[Number(id)]!));
        }}
        onSkip={dismiss}
        skipLabel="Cancel"
      />
    ),
    placeholder: undefined,
    send: () => false,
  };
}

function PermissionGate({ v, cwd, phone, autoFocus, onAnswer }: { v: PermissionView; cwd: string; phone: boolean; autoFocus: boolean; onAnswer: (a: AskPermissionAnswer) => void }) {
  const use = useMemo((): Use | null => (v.edit ? { k: "tool_use", id: "gate", name: v.edit.name, input: v.edit.input } : null), [v.edit]);
  const diff = use ? <EditBody use={use} /> : null;
  const folder = cwd.split(/[\\/]/).filter(Boolean).slice(-2).join("/");
  return (
    <AgentAsk
      presentation="gate"
      kind="permission"
      data-ask="permission"
      autoFocus={autoFocus}
      tool={v.tool}
      eyebrow={v.agent ? `${v.agent} wants to` : undefined}
      summary={
        <>
          {v.verb} <code>{v.target}</code>
        </>
      }
      // the exact thing, on one line in the well; an edit's change sits under it (one tap away on a phone)
      input={v.input || undefined}
      detail={diff ? phone ? <Change>{diff}</Change> : diff : v.boxed ? <TerminalOutput text={v.boxed} maxLines={10} /> : undefined}
      reason={v.reason || undefined}
      cwd={folder || undefined}
      alwaysOptions={v.always}
      onAnswer={onAnswer}
    />
  );
}
