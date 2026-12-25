/**
 * How long somebody still has. PokerNow writes no figure: it draws a bar in two parts, the
 * ordinary time and the time bank, each a percentage of all the time that player had when
 * their turn began. How fast the bar shrinks says how many seconds a percent is; and since
 * the ordinary time is the same for everybody, one turn watched from its start is enough to
 * know it at once on the next.
 */
export interface Bar { /** Whose bar it is, by the page's own seat. */ seat: string; /** Percent of the whole that is left of each part. */ normal: number; bank: number; /** The page says it is nearly over. */ red: boolean }
export interface Left { /** Seconds, once they are known. */ seconds: number | undefined; /** 0–1 of all the time there was. */ share: number; /** Into the time bank, or into the last moments. */ state: 'fine' | 'bank' | 'low' }

const percent = (part: HTMLElement | null, whole: HTMLElement): number => { if (!part) return 0; const written = part.style.width; return written.endsWith('%') ? parseFloat(written) || 0 : (part.offsetWidth / Math.max(1, whole.offsetWidth)) * 100; };
/** The bar of whoever's turn it is, as the page has it now. */
export function barOf(document: Document): Bar | undefined {
  const player = document.querySelector<HTMLElement>('.table .table-player.decision-current'), bar = player?.querySelector<HTMLElement>('.time-to-talk'); if (!player || !bar) return undefined; const normal = bar.querySelector<HTMLElement>('.normal-time'), bank = bar.querySelector<HTMLElement>('.time-bank'); if (!normal && !bank) return undefined;
  return { seat: /table-player-\d+/.exec(player.className)?.[0] ?? '', normal: percent(normal, bar), bank: percent(bank, bar), red: Boolean(bar.querySelector('.red')) || bar.classList.contains('red') };
}

/** Moments at which the bar moved, and what was left of it: how fast it runs is the slope through all of them. */
interface Mark { at: number; total: number }
const slope = (marks: readonly Mark[]): number => { const n = marks.length, at = marks.reduce((sum, mark) => sum + mark.at, 0) / n, total = marks.reduce((sum, mark) => sum + mark.total, 0) / n; let over = 0, under = 0; for (const mark of marks) { over += (mark.at - at) * (mark.total - total); under += (mark.at - at) ** 2; } return under > 0 ? -over / under : 0; };

export class Countdown {
  /** Seconds of ordinary time at this table, once a turn has been timed. */
  private ordinary: number | undefined;
  private turn: string | undefined;
  private marks: Mark[] = [];
  private last: Mark | undefined;
  /** What the ordinary part measured when the turn began, if it was seen beginning. */
  private began: number | undefined;
  /** The last figure given out: a clock that counts down never goes up a second because a measurement got better. */
  private given: number | undefined;

  /** Nobody has to decide: the next bar is a new turn, whoever's it is. */
  rest(): void { this.turn = undefined; }

  /** `now` in seconds. */
  read(bar: Bar, now: number): Left {
    const total = Math.max(0, Math.min(100, bar.normal + bar.bank)), { last } = this;
    // Another player, or the same one again: a bar only ever grows, or falls by a leap, when it is a new one.
    if (bar.seat !== this.turn || !last || total > last.total + 1.5 || (last.total - total > 12 && now - last.at < 1.6)) { this.turn = bar.seat; this.marks = []; this.last = { at: now, total }; this.began = total > 96 ? bar.normal : undefined; this.given = undefined; }
    else if (total < last.total - 0.01) { this.last = { at: now, total }; this.marks.push(this.last); if (this.marks.length > 400) this.marks.splice(0, 100); }
    const { marks, began } = this, latest = this.last!, span = marks.length > 1 ? latest.at - marks[0]!.at : 0, measured = span > 1.8 && marks[0]!.total - latest.total > 0.8 ? slope(marks) : undefined, whole = began !== undefined && began > 4 ? began : undefined;
    if (measured && whole && span > 3) { const seconds = whole / measured, even = Math.round(seconds); this.ordinary = Math.abs(seconds - even) < Math.max(0.35, even * 0.05) ? even : seconds; }
    const rate = whole && this.ordinary ? whole / this.ordinary : measured; let seconds = rate ? Math.max(0, latest.total / rate - Math.min(1.2, now - latest.at)) : undefined;
    if (seconds !== undefined) { const { given } = this; if (given !== undefined && seconds > given && seconds < given + 4) seconds = given; this.given = seconds; }
    return { seconds, share: total / 100, state: bar.red || (seconds !== undefined && seconds < 5.05) ? 'low' : bar.normal < 0.05 && bar.bank > 0 ? 'bank' : 'fine' };
  }
}
