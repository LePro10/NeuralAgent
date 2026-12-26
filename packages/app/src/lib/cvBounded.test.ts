import assert from "node:assert/strict";
import { test } from "node:test";
import { emptyConversation, type Conversation, type CvAttachResult, type CvBlock, type CvMessage, type DaemonClient } from "@neuralagent/protocol";
import { KEEP_MESSAGES, MAX_MESSAGES, NO_PAST, trim, withPrompt } from "../components/claude/bounded.ts";
import { checkpointRows } from "../components/claude/composerData.ts";
import { conversationOf, type LiveConversation } from "../components/claude/conversationStore.ts";
import { entryCache, toEntries, type Turn } from "../components/claude/entries.ts";
import { promptTurns } from "../components/claude/transcriptData.ts";

/** Message `i` of a long run: every 100th is a prompt, then text, a call and its result in turn. */
function at(i: number, turn = 100): CvMessage {
  const m = (role: "user" | "assistant", b: CvBlock) => ({ i, id: `m${i}`, role, ts: 1000 * i, blocks: [b] }) as CvMessage;
  if (i % turn === 0) return m("user", { k: "text", text: `prompt ${i}` });
  if (i % 3 === 1) return m("assistant", { k: "text", text: `text ${i}` });
  if (i % 3 === 2) return m("assistant", { k: "tool_use", id: `t${i}`, name: "Edit", input: { file_path: `/f${i % 5}.ts`, old_string: "a", new_string: "b\nc" } } as CvBlock);
  return m("user", { k: "tool_result", tool_use_id: `t${i - 1}`, text: "ok" } as CvBlock);
}
const range = (from: number, to: number, turn?: number) => Array.from({ length: to - from }, (_, n) => at(from + n, turn));
const conv = (messages: CvMessage[], more = false): Conversation => ({ ...emptyConversation(), ready: true, messages, more });

test("a long conversation is trimmed where a piece starts, and says there is more", () => {
  const c = trim(conv(range(0, MAX_MESSAGES + 1)), NO_PAST);
  assert.ok(c.conv.messages.length >= KEEP_MESSAGES && c.conv.messages.length <= KEEP_MESSAGES + 5);
  assert.equal(c.conv.more, true);
  assert.match(JSON.stringify(c.conv.messages[0]!.blocks[0]), /"text"/);
  assert.equal(trim(conv(range(0, MAX_MESSAGES)), NO_PAST).conv.messages.length, MAX_MESSAGES);
});

test("what the reader looks at stays", () => {
  const c = trim(conv(range(0, 600)), NO_PAST, { read: 50, drawn: 550 });
  assert.ok(c.conv.messages[0]!.i <= 50);
  // Not for ever: days of messages under a place nobody came back to.
  assert.ok(trim(conv(range(0, 6000)), NO_PAST, { read: 50, drawn: 5900 }).conv.messages.length < 200);
});

test("the rewind list is the same whether its messages are in memory or not", () => {
  const ms = range(0, 950);
  const whole = checkpointRows(toEntries(ms));
  const { conv: c, past } = trim(conv(ms), NO_PAST);
  const cut = checkpointRows(toEntries(withPrompt(c.messages, past)), undefined, past);
  assert.deepEqual(cut.map((r) => [r.id, r.current]), whole.map((r) => [r.id, r.current]));
  const files = (r: (typeof whole)[number]) => [...(r.files ?? [])].sort((a, b) => a.path.localeCompare(b.path));
  assert.deepEqual(cut.map(files), whole.map(files));
});

test("a running turn stays the same turn while its beginning leaves memory", () => {
  const { conv: c, past } = trim(conv(range(0, 700, 1000)), NO_PAST);
  const turns = promptTurns(toEntries(withPrompt(c.messages, past)));
  assert.deepEqual(turns.map((t) => t.key), ["m0"]);
  assert.equal(turns[0]!.user!.m.ts, 0);
});

test("one more message leaves every other piece and turn the same object", () => {
  const cache = entryCache();
  const ms = range(0, 260);
  const a = promptTurns(toEntries(ms, cache));
  const b = promptTurns(toEntries([...ms, at(260)], cache), a);
  assert.deepEqual(b.slice(0, 2).map((t, i) => t === a[i]), [true, true]);
  const pieces = (t: (typeof a)[number]) => t.body.flatMap((e) => (e.t === "turn" ? (e as Turn).pieces : []));
  const [old, now] = [pieces(a[2]!), pieces(b[2]!)];
  // The last call got its text or result; everything before it is untouched.
  assert.ok(old.slice(0, -1).every((p, i) => p === now[i]));
});

// ── the store ──

type Handlers = { reset: (r: CvAttachResult) => void; event: (e: unknown) => void };
function fake() {
  let on: Handlers | null = null;
  const calls: { p: { before: number } }[] = [];
  const client = {
    attachCv: (_sid: string, h: Handlers) => ((on = h), () => void (on = null)),
    req: async (r: { p: { before: number } }) => (calls.push(r), { messages: range(Math.max(0, r.p.before - 120), r.p.before), more: r.p.before > 120 }),
  } as unknown as DaemonClient;
  return { client, calls, on: () => on };
}
const page = (from: number, to: number) => ({ messages: range(from, to), more: from > 0, meta: { transcript: "a" }, prompt: null, tasks: [] }) as unknown as CvAttachResult;
const ids = (l: LiveConversation) => l.get().conv.messages.map((m) => m.i);
const unbroken = (l: number[]) => l.every((x, n) => n === 0 || x === l[n - 1]! + 1);

test("thousands of live messages leave the conversation short, and older ones come back", async () => {
  const { client, on, calls } = fake();
  const live = conversationOf(client, "s", 1);
  const off = live.mount();
  on()!.reset(page(0, 120));
  for (let i = 120; i < 5000; i++) {
    on()!.event({ k: "upsert", message: at(i) });
    assert.ok(live.get().conv.messages.length <= MAX_MESSAGES + 1);
  }
  assert.ok(unbroken(ids(live)));
  assert.equal(live.get().past.prompts.length, Math.ceil(ids(live)[0]! / 100));
  const first = ids(live)[0]!;
  await live.loadOlder();
  assert.equal(calls[0]!.p.before, first);
  assert.equal(ids(live)[0], first - 120);
  assert.ok(unbroken(ids(live)));
  // Prompts that are in memory again are not kept twice.
  assert.ok(live.get().past.prompts.every((p) => p.i < ids(live)[0]!));
  off();
});

test("one long run of steps is not loaded and trimmed in a circle", async () => {
  // Nothing but calls and results after a first text: one row at the end, however much is loaded.
  const step = (i: number): CvMessage =>
    i % 2 ? at(3 * i + 2, 1e9) : at(3 * i, 1e9);
  const only = (i: number) => ({ ...step(i), i, id: `m${i}` });
  const calls: number[] = [];
  let on: Handlers | null = null;
  const pages = (from: number, to: number) => Array.from({ length: to - from }, (_, n) => only(from + n));
  const client = {
    attachCv: (_sid: string, h: Handlers) => ((on = h), () => void (on = null)),
    req: async (r: { p: { before: number } }) => (calls.push(r.p.before), { messages: pages(Math.max(0, r.p.before - 120), r.p.before), more: r.p.before > 120 }),
  } as unknown as DaemonClient;
  const live = conversationOf(client, "s", 1);
  live.mount();
  on!.reset({ ...page(0, 0), messages: pages(1000, 1120), more: true } as CvAttachResult);
  const view = {};
  // The view at the end: it draws the one row and asks for more as long as its pane is not full.
  const draw = async () => {
    live.keep(view, ids(live)[0]!, false);
    await live.loadOlder();
  };
  for (let n = 0; n < 6; n++) await draw();
  for (let i = 1120; i < 1720; i++) {
    on!.event({ k: "upsert", message: only(i) });
    await draw();
  }
  assert.ok(calls.length <= 4, `${calls.length} requests`);
  assert.ok(ids(live).length <= 901 && unbroken(ids(live)));
  // Someone who scrolls up gets what is before it.
  const before = calls.length;
  live.keep(view, ids(live)[0]!, true);
  await live.loadOlder();
  assert.equal(calls.length, before + 1);
});

test("a reconnect continues the conversation; a long gap starts it anew", () => {
  const { client, on } = fake();
  const live = conversationOf(client, "s", 1);
  live.mount();
  on()!.reset(page(0, 120));
  for (let i = 120; i < 200; i++) on()!.event({ k: "upsert", message: at(i) });
  on()!.reset(page(90, 210));
  assert.deepEqual([ids(live)[0], ids(live).at(-1), unbroken(ids(live))], [0, 209, true]);
  on()!.reset(page(900, 1020));
  assert.deepEqual([ids(live)[0], live.get().past.prompts.length, live.get().conv.more], [900, 0, true]);
});

test("an update of a message that left memory does not come back as a new one", () => {
  const { client, on } = fake();
  const live = conversationOf(client, "s", 1);
  live.mount();
  on()!.reset(page(0, 120));
  for (let i = 120; i < 500; i++) on()!.event({ k: "upsert", message: at(i) });
  const before = ids(live);
  on()!.event({ k: "upsert", message: { ...at(100), checkpoint: true } });
  assert.deepEqual(ids(live), before);
  assert.equal((live.get().past.prompts.find((p) => p.i === 100) as { checkpoint?: boolean }).checkpoint, true);
});

test("an older page that comes after the conversation was replaced is not put in front of the new one", async () => {
  const { client, on } = fake();
  const live = conversationOf(client, "late", 1);
  const off = live.mount();
  on()!.reset(page(300, 420));
  const asked = live.loadOlder();
  on()!.reset({ ...page(0, 3), meta: { transcript: "b" } } as unknown as CvAttachResult);
  await asked;
  assert.deepEqual(ids(live), [0, 1, 2]);
  assert.equal(live.get().loadingOlder, false);
  off();
});
