/**
 * How long somebody still has. PokerNow writes no figure: it draws a bar in two parts, the
 * ordinary time and the extra time, each a percentage of all the time the turn has. How fast
 * the bar shrinks says how many seconds a percent is; and since the ordinary time is the same
 * for everybody, one turn watched from its start is enough to know it at once on the next.
 *
 * Asking for extra time makes the whole longer, so the page measures both parts against more:
 * the ordinary part shrinks at a stroke although no time has gone by, and by how much says
 * what a percent is worth from then on.
 */
export interface Bar { /** Whose bar it is, by the page's own seat. */ seat: string; /** Percent of the whole that is left of each part. */ normal: number; bank: number; /** The page says it is nearly over. */ red: boolean }
export interface Left { /** Seconds, once they are known. */ seconds: number | undefined; /** 0–1 of all the time there was. */ share: number; /** Into the extra time, or into the last moments. */ state: 'fine' | 'bank' | 'low' }

const percent = (part: HTMLElement | null, whole: HTMLElement): number => { if (!part) return 0; const written = part.style.width; return written.endsWith('%') ? parseFloat(written) || 0 : (part.offsetWidth / Math.max(1, whole.offsetWidth)) * 100; };
/** The bar of whoever's turn it is, as the page has it now. It is gone from the moment they have acted. */
export function barOf(document: Document): Bar | undefined {
  const player = document.querySelector<HTMLElement>('.table .table-player.decision-current'), bar = player?.querySelector<HTMLElement>('.time-to-talk'); if (!player || !bar) return undefined; const normal = bar.querySelector<HTMLElement>('.normal-time'), bank = bar.querySelector<HTMLElement>('.time-bank:not(.normal-time)'); if (!normal && !bank) return undefined;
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
  private last: { at: number; total: number; normal: number; bank: number } | undefined;
  /** What the ordinary part measured when the turn began, if it was seen beginning and the whole has not changed since. */
  private began: number | undefined;
  /** Percent a second, once it is known by any means. */
  private rate: number | undefined;
  /** The last figure given out: a clock that counts down never goes up a second because a measurement got better. */
  private given: number | undefined;

  /** Nobody is being waited for: the next bar is a new turn, whoever's it is. */
  rest(): void { this.turn = undefined; }

  /** `now` in seconds. `turn` tells one turn from the next where the seat alone cannot: the same player acting last on one street and first on the next. */
  read(bar: Bar, now: number, turn = bar.seat): Left {
    const total = Math.max(0, Math.min(100, bar.normal + bar.bank)), seen = { at: now, total, normal: bar.normal, bank: bar.bank }, { last } = this;
    const full = total > 96 && bar.normal > 4;
    if (turn !== this.turn || !last || (full && bar.normal > last.normal + 1)) {
      this.turn = turn; this.marks = []; this.last = seen; this.given = undefined; this.began = full ? bar.normal : undefined; this.rate = this.began !== undefined && this.ordinary ? this.began / this.ordinary : undefined;
    } else {
      const ran = Math.min(last.normal, (this.rate ?? 0) * (now - last.at));
      if (bar.bank > last.bank + 0.25 || bar.normal > last.normal + 0.25) {
        // More time: whatever is left of the part that had none added is the same seconds, and a smaller share.
        const anchor = bar.normal > last.normal + 0.25 ? [last.bank, bar.bank] : [last.normal - ran, bar.normal], [was, is] = anchor as [number, number];
        // With nothing left to measure by, what was left and what is left now still say how much was added.
        const whole = this.rate ? 100 / this.rate : 0, left = this.rate ? Math.max(0, last.total / this.rate - Math.min(1.2, now - last.at)) : 0, share = total / 100, more = share < 0.97 ? (share * whole - left) / (1 - share) : 0;
        this.rate = !this.rate ? undefined : was > 1.5 && is > 0.5 && is < was ? this.rate * (is / was) : more > 0.5 ? 100 / (whole + more) : undefined; this.marks = []; this.last = seen; this.began = this.given = undefined;
      } else if (total < last.total - 0.004) {
        // A gap (the game was paused, or this window was asleep) says nothing about how fast time runs.
        if (now - last.at > 1.5) this.marks = [];
        this.last = seen; this.marks.push({ at: now, total }); if (this.marks.length > 400) this.marks.splice(0, 100);
      }
    }
    const { marks, began } = this, latest = this.last!, span = marks.length > 1 ? latest.at - marks[0]!.at : 0, measured = span > (marks.length > 5 ? 1 : 1.8) && marks[0]!.total - latest.total > 0.4 ? slope(marks) : undefined;
    // Believed at once where nothing better is known, or where what was assumed is plainly wrong; otherwise once it has been watched for a while.
    if (measured && (!this.rate || span > 3 || Math.abs(measured / this.rate - 1) > 0.15)) this.rate = measured;
    if (measured && began !== undefined && span > 3) { const seconds = began / measured, even = Math.round(seconds); this.ordinary = Math.abs(seconds - even) < Math.max(0.35, even * 0.05) ? even : seconds; this.rate = began / this.ordinary; }
    let seconds = this.rate ? Math.max(0, latest.total / this.rate - Math.min(1.2, now - latest.at)) : undefined;
    if (seconds !== undefined) { const { given } = this; if (given !== undefined && seconds > given && seconds < given + 4) seconds = given; this.given = seconds; }
    return { seconds, share: total / 100, state: bar.red && (bar.normal < 0.05 || bar.bank < 0.05) || (seconds !== undefined && seconds < 5.05) ? 'low' : bar.normal < 0.05 && bar.bank > 0 ? 'bank' : 'fine' };
  }
}
