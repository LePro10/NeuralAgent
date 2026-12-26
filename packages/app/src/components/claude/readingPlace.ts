/**
 * Keeps the words the reader has before them where they are (`holdPlace.ts` says when they may move).
 *
 * After every change of the content or of the view, before it is painted: how far has the first line on
 * screen moved inside the content, and where does the view have to stand for that? The lines are the
 * elements themselves: rows keep their identity, so the line is still in the document afterwards; when
 * it is not (its run of steps folded, a turn got its prompt), one of the next ones is. Places are
 * measured inside the content, so neither a scroll in between nor a running glide changes them.
 * (WebKit has no scroll anchoring of its own, and Chromium's is off: this is for both.)
 */
import { byTab } from "../../lib/keyboard";
import { LINES } from "./anchor";
import { Glide } from "./glide";
import { place, type Before } from "./holdPlace";
import { firstVisible, type StickModel } from "./stickModel";

/** This many lines from the first visible one on are remembered. */
const HOLD = 32;
/** A long answer that comes at once does not fly by: it travels this part of the view at most. */
const TRAVEL = 0.4;

export interface Parts {
  /** What scrolls. */
  view: HTMLElement;
  /** Everything in it, as tall as it is. */
  content: HTMLElement;
  /** The empty box at the content's end that lies under the prompt bar. */
  foot: HTMLElement | null;
  /** The empty box after the content: room held. */
  room: HTMLElement;
}

export class ReadingPlace {
  readonly glide = new Glide();
  private p: Parts;
  private model: StickModel;
  private fit: (view: HTMLElement) => number;
  private lines: { el: Element; top: number }[] = [];
  /** Lines from the first one on to the end. */
  private left = 0;
  private top = 0;
  private wrote: number | null = null;
  /** What the engine made of it: where the words were painted. */
  private seen = 0;
  /** Where the view stood while a render was prepared. */
  private before: number | null = null;
  private room = 0;
  private tall = 0;
  private height = -1;
  private foot = 0;
  /** What `fit` took off `foot`, and the prompt bar's height with it. */
  private given = 0;
  private bar = 0;
  private client = 0;
  private width = 0;
  private press: { opened: string | null } | null = null;
  private leap = false;

  /** `fit`: called before the view goes to its end, the last chance to change `foot`; says how much it took off. */
  constructor(p: Parts, model: StickModel, fit: (view: HTMLElement) => number) {
    this.p = p;
    this.model = model;
    this.fit = fit;
  }

  /** The reader pressed a button in the content: what grows from now on until something new comes is theirs. */
  pressed(on: Element | null) {
    this.press = on ? { opened: on.getAttribute("aria-controls") } : null;
  }

  /** The reader wants to be at the end: the way there is short, however far it was. */
  toEnd() {
    this.press = null;
    this.leap = true;
    this.model.pin();
    this.settle();
  }

  /** Another conversation: nothing to hold on to. */
  forget() {
    this.glide.stopAll();
    this.lines = [];
    this.height = -1;
    this.press = null;
    this.hold(0, false);
  }

  /**
   * Holds `px` of room. A view that scrolls (`over`) always gets a pixel more than needed: the engine rounds how
   * far it scrolls, and rounded down that pulled every line down by one. What fits into what is held stays as it is: a
   * wheel that runs into that pixel would get another one each time.
   */
  private hold(px: number, over: boolean, top = 0) {
    this.room = px;
    const { view, room } = this.p;
    const set = (tall: number) => {
      if (tall === this.tall) return;
      this.tall = tall;
      room.style.height = `${tall}px`;
    };
    const tall = px || over ? Math.ceil(px) + 1 : 0;
    if (!over || px > this.tall + 0.5 || px <= this.tall - 2) set(tall);
    else if (px > this.tall - 1 && view.scrollHeight - view.clientHeight < top) set(tall);
  }

  private pad() {
    return parseFloat(getComputedStyle(this.p.view).paddingTop) || 0;
  }

  /**
   * A render is being prepared: where the view stands now. While the render is put in, WebKit may cut
   * `scrollTop` off (rows on top gone, the ones below not there yet), and then it says something else.
   */
  noted() {
    this.before = this.p.view.scrollTop;
  }

  /** Puts the view where it belongs after a change. Asked twice, it does nothing the second time. */
  settle() {
    const { view, content, foot } = this.p;
    const { model, before } = this;
    this.before = null;
    const client = view.clientHeight;
    if (!client || !content.isConnected) return;
    if (model.pinned && !model.shouldFollow()) return;
    if (model.pinned && !this.room) this.given = this.fit(view);
    const width = view.clientWidth;
    const box = content.getBoundingClientRect();
    // (Not `offsetHeight`: while a card opens these are parts of a pixel.)
    const under = foot?.getBoundingClientRect().height ?? 0;
    const bar = under + this.given;
    const height = box.height - under;
    const first = this.height < 0;
    const at = (el: Element) => el.getBoundingClientRect().top - box.top - this.glide.off(el);
    const line = this.lines.find((l) => l.el.isConnected);
    const same = client === this.client && width === this.width && Math.abs(under - this.foot) < 0.5 && Math.abs(height - this.height) < 0.5;
    const still = (l: { el: Element; top: number } | undefined) => !!l?.el.isConnected && Math.abs(at(l.el) - l.top) < 0.5;
    if (same && !this.leap && still(this.lines[0]) && still(this.lines.at(-1)) && this.wrote !== null && Math.abs(view.scrollTop - this.wrote) < 1) return;
    const pad = this.pad();
    const long = pad + box.height - client;
    const end = Math.max(0, long);

    // Where the view stands: what was written to the last bit (the engine rounds), or where it was before
    // the engine cut it off because the content was shorter, be it only in the middle of a render. (At the
    // end nothing else takes it up: the reader's own hand unpins first.)
    let top = before ?? view.scrollTop;
    if (this.wrote !== null && Math.abs(top - this.wrote) < 1) top = this.wrote;
    else if (top < this.top && model.pinned && this.wrote !== null) top = this.top;
    else if (top < this.top && top >= view.scrollHeight - client - 1 && (height < this.height || client > this.client)) top = this.top;

    let shift: number | null = line ? at(line.el) - line.top : null;
    if (!line && this.lines.length && !model.pinned) {
      const all = content.querySelectorAll(LINES);
      const el = all[Math.max(0, all.length - this.left)];
      if (el) shift = at(el) - this.lines[0]!.top;
    }

    // (Another size of the view: every line breaks anew, and what grows by that nobody opened.)
    if (client !== this.client || width !== this.width) this.press = null;
    const pressed = this.pressing(box.top, client - under - pad);
    const b: Before = {
      top,
      shift: first ? null : shift,
      client,
      end,
      room: this.room,
      grew: !first && height > this.height + 0.5,
      shrank: !first && height < this.height - 0.5,
      sameView: client === this.client && width === this.width,
      bar: first ? 0 : end - Math.max(0, long - (bar - this.bar)),
      pinned: model.pinned,
      pressed,
    };
    const a = place(b);
    if (a.pinned !== model.pinned) a.pinned ? model.pin() : model.read();
    // Words that stay, stay on the very pixel they were painted on, whichever way the engine rounded.
    const pixel = Math.round(this.seen + a.top - top);
    const goal = a.pinned && !a.by && Math.abs(pixel - a.top) < 1 ? pixel : a.top;
    this.hold(a.room, end > 0, goal);
    if (Math.abs(view.scrollTop - goal) >= 0.5) {
      model.programmatic(performance.now());
      view.scrollTop = goal;
    }
    // At the very end the engine has the last word (it scrolls whole pixels): what it made of it is where the
    // words are, and where they stay when room is held.
    const got = (this.seen = view.scrollTop);
    this.wrote = this.top = a.pinned && !a.room && Math.abs(got - a.top) < 1 ? got : a.top;
    const most = client * TRAVEL;
    // (By what is seen, whole pixels: half a pixel too far is a twitch at the start.)
    const by = a.by && a.by + got - a.top;
    if (this.leap) this.glide.add(content, Math.max(0, a.top - top), most);
    else if (a.glide || (this.glide.on(content) && a.by)) this.glide.add(content, by, most);
    // Lines that change their place among the others (a long run folds its oldest step) glide there, too.
    const were = a.pinned && b.sameView && !pressed && !this.leap ? new Map(this.lines.map((l) => [l.el, l.top + (shift ?? 0)])) : null;
    this.leap = false;
    this.height = height;
    this.foot = under;
    this.bar = bar;
    this.client = client;
    this.width = width;
    this.look();
    for (const l of this.lines) {
      const was = were?.get(l.el);
      if (was !== undefined && Math.abs(l.top - was) >= 1) this.glide.add(l.el, was - l.top, most);
    }
  }

  private pressing(from: number, clear: number): Before["pressed"] {
    if (!this.press) return undefined;
    const el = this.press.opened ? document.getElementById(this.press.opened) : null;
    const r = el?.isConnected ? el.getBoundingClientRect() : null;
    return { clear, opened: r ? { top: r.top - from, height: r.height } : undefined };
  }

  /** Remembers the first lines on screen. */
  private look() {
    const from = this.p.content.getBoundingClientRect().top;
    const all = this.p.content.querySelectorAll(LINES);
    const at = (j: number) => {
      const r = all[j]!.getBoundingClientRect();
      return { top: r.top - from - this.glide.off(all[j]!), height: r.height };
    };
    // (The content begins under the header, so a line above `top` is behind it.)
    const i = firstVisible(all.length, at, this.top);
    this.left = all.length - i;
    this.lines = [];
    for (let j = i; j >= 0 && j < all.length && j < i + HOLD; j++) {
      const { top } = at(j);
      if (this.lines.length && top > this.top + this.client) break;
      this.lines.push({ el: all[j]!, top });
    }
    // Who goes through the chat with Tab is where the keyboard is: that stays, also when steps come in under its message.
    const on = byTab() ? document.activeElement : null;
    if (!on || !this.p.content.contains(on)) return;
    const top = on.getBoundingClientRect().top - from - this.glide.off(on);
    if (top >= this.top && top < this.top + this.client) this.lines.unshift({ el: on, top });
  }

  /**
   * At the end, and the view stands above where it was put, with no hand on it: a part of the chat rendered
   * and the engine cut `scrollTop` off for a content that was shorter only in the middle of that. Nothing of
   * it was painted yet, so the words go back without a movement (`settle`).
   */
  clipped() {
    return this.model.pinned && !this.model.held && this.wrote !== null && this.p.view.scrollTop <= this.wrote - 1;
  }

  /** The view was scrolled. */
  scrolled() {
    const { view, content } = this.p;
    this.before = null;
    // A change that no observer has reported yet: first where it put the line, then where the line went.
    if (Math.abs(content.offsetHeight - (this.height + this.foot)) > 1) this.settle();
    const top = view.scrollTop;
    if (this.wrote !== null && Math.abs(top - this.wrote) < 1) return;
    this.wrote = null;
    this.top = this.seen = top;
    if (this.room) this.hold(Math.max(0, top - this.end()), this.end() > 0, top);
    this.look();
  }

  /** The last `scrollTop` with words at the end of the view. */
  end() {
    return Math.max(0, this.pad() + this.p.content.offsetHeight - this.p.view.clientHeight);
  }
}
