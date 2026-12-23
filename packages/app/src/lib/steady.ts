// A yes counts only for the question you saw. Rows of the agents list move when a question comes in, so a
// tap meant for one agent, or the second half of a double tap, can land on another agent's Allow. The
// button takes a yes once it stood still in its place, with the same question, for a while: a moment after
// you scrolled, longer after it appeared or the list moved it. (A tap that comes too early says so.)
export const AFTER_SCROLL_MS = 300;
export const AFTER_MOVE_MS = 1000;

export class Steady {
  #place: { x: number; y: number } | null = null;
  #question = "";
  #from = Infinity;

  /** Where the button is now (null: nobody can see it) and what it answers. `scrolled`: the reader moves it. */
  look(place: { x: number; y: number } | null, question: string, now: number, scrolled = false): void {
    const old = this.#place;
    const same = old && place && question === this.#question;
    if (same && Math.abs(place.x - old.x) <= 2 && Math.abs(place.y - old.y) <= 2) return;
    // Scrolling never shortens the wait of a button that has just appeared.
    this.#from = same && scrolled ? Math.max(this.#from, now + AFTER_SCROLL_MS) : now + AFTER_MOVE_MS;
    this.#place = place;
    this.#question = question;
  }

  ready(now: number): boolean {
    return this.#place !== null && now >= this.#from;
  }
}
