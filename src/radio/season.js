import { EventEmitter } from 'node:events';

/** Build switch: the first release made after the cutoff turns this off. */
export const CHRISTMAS_EDITION = true;

/** Local midnight beginning 26 December 2026; the year is pinned so it never returns. */
export const christmasEnd = () => new Date(2026, 11, 26);

const TICK_MS = 60_000;

/** `LVX_NOW` pins the local date for checks; nothing else reads the system clock here. */
const defaultNow = () => (process.env.LVX_NOW ? new Date(process.env.LVX_NOW) : new Date());

const isBefore = (now, end) => now.getTime() < end.getTime();

/**
 * Owns whether the Christmas edition is on air. The server computes it so the
 * main window, the mini player and a hidden window read the same season.
 */
export class Season extends EventEmitter {
  #now;
  #enabled;
  #tickMs;
  #active;
  #timer = null;

  constructor({ now = defaultNow, enabled = CHRISTMAS_EDITION, tickMs = TICK_MS } = {}) {
    super();
    this.#now = now;
    this.#enabled = enabled;
    this.#tickMs = tickMs;
    this.#active = this.#compute();
  }

  #compute() {
    if (!this.#enabled) return false;
    const now = this.#now();
    // An unreadable clock keeps the decorations off rather than on forever.
    return !Number.isNaN(now.getTime()) && isBefore(now, christmasEnd());
  }

  #stopTimer() {
    if (this.#timer) clearInterval(this.#timer);
    this.#timer = null;
  }

  #tick() {
    const active = this.#compute();
    if (active === this.#active) return;
    this.#active = active;
    if (!active) this.#stopTimer();
    this.emit('change');
  }

  /** Rechecks every minute while the edition is on; an inactive season needs no clock. */
  start() {
    if (!this.#active || this.#timer) return this;
    this.#timer = setInterval(() => this.#tick(), this.#tickMs);
    this.#timer.unref?.();
    return this;
  }

  close() {
    this.#stopTimer();
  }

  snapshot() {
    return { christmas: { active: this.#active, endsAt: christmasEnd().toISOString() } };
  }
}
