import { renderReplica, type ReplicaCard, type ReplicaSeat, type ReplicaState } from './markup';

/**
 * A scripted hand played on the replica table. It changes the markup the way
 * the real game does (classes toggled in place, board cards added face down
 * then turned a beat apart), which makes it both the studio's live demo and
 * the fixture the browser tests drive.
 */
const NAMES = ['You', 'Maya', 'Alex', 'Jordan', 'Riley', 'Sam', 'Casey', 'Avery', 'Morgan', 'Quinn'];
const LAYOUTS: Record<number, number[]> = {
  2: [1, 6], 3: [1, 4, 8], 4: [1, 3, 6, 9], 5: [1, 3, 5, 7, 9], 6: [1, 2, 4, 6, 8, 9],
  7: [1, 2, 3, 5, 6, 8, 9], 8: [1, 2, 3, 4, 6, 7, 8, 9], 9: [1, 2, 3, 4, 5, 6, 7, 8, 9], 10: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
};
const BOARD = ['As', 'Kh', '7c', 'Qd', '8h'];
const SECOND = ['2h', 'Td', '9s', '4c', 'Js'];
const HERO = ['Ah', 'Jh'];
const OMAHA = ['9c', '4d'];
const VILLAIN = ['Kd', 'Qs'];
/** Whoever you beat in the hand that is played right through: your pair of aces against a pair of kings. */
const LOSER = ['Kd', '9s'];

export type Street = 'deal' | 'flop' | 'turn' | 'river';

export class Scenario {
  state: ReplicaState;
  /** Deal four cards each, and two boards: the way a PLO bomb pot is played. */
  omaha = false;
  double = false;
  private token = 0;
  private hand = 0;

  constructor(private readonly root: HTMLElement, players = 6, orientation: ReplicaState['orientation'] = 'landscape') {
    this.state = this.fresh(players, orientation);
  }

  private fresh(players: number, orientation: ReplicaState['orientation']): ReplicaState {
    const count = Math.min(10, Math.max(2, Math.round(players)));
    const positions = LAYOUTS[count]!;
    const seats: ReplicaSeat[] = positions.map((position, index) => ({
      position, id: `p${index}`, name: NAMES[index]!, stack: [2480, 1815, 2940, 3260, 2000, 1500, 5120, 2210, 1975, 2650][index]!, you: index === 0,
    }));
    return { orientation, blinds: [10, 20], owner: 'The House', pot: 0, board: [], seats, dealer: positions[positions.length - 1], openSeats: [] };
  }

  render(): void { renderReplica(this.root, this.state); }
  get players(): number { return this.state.seats.length; }

  /** Cancel anything in progress; the table stays as it is. */
  stop(): void { this.token++; }

  setPlayers(players: number): void {
    this.stop();
    this.state = this.fresh(players, this.state.orientation);
    this.render();
  }

  setOrientation(orientation: ReplicaState['orientation']): void {
    this.state.orientation = orientation;
    this.render();
  }

  private sleep(ms: number, token: number): Promise<boolean> {
    return new Promise((resolve) => setTimeout(() => resolve(token === this.token), ms));
  }

  private seat(index: number): ReplicaSeat { return this.state.seats[index % this.state.seats.length]!; }

  /** Clear the felt for a new hand without dealing. */
  clear(): void {
    for (const seat of this.state.seats) {
      Object.assign(seat, { bet: undefined, cards: undefined, deciding: false, winner: false, folded: false, gained: undefined, handMessage: undefined, timer: undefined, busted: false });
    }
    this.state.board = [];
    this.state.second = undefined;
    this.state.pot = 0;
    this.state.potGone = false;
    this.state.fullPot = undefined;
    this.state.decisions = undefined;
  }

  /** Put the table at rest just before a street, so that street can be shown on its own. */
  prepare(street: Street): void {
    this.stop();
    this.clear();
    const dealt = street !== 'deal';
    if (dealt) this.giveCards();
    const count = street === 'turn' ? 3 : street === 'river' ? 4 : 0;
    this.state.board = BOARD.slice(0, count).map((value) => ({ value, flipped: true }));
    if (this.double && dealt) this.state.second = SECOND.slice(0, count).map((value) => ({ value, flipped: true }));
    this.state.pot = street === 'deal' ? 0 : street === 'flop' ? 180 : street === 'turn' ? 460 : 900;
    this.render();
  }

  private giveCards(): void {
    const own = this.omaha ? [...HERO, ...OMAHA] : HERO;
    this.state.seats.forEach((seat) => { seat.cards = seat.you ? own.map((value) => ({ value, flipped: true })) : own.map(() => ({})); });
  }

  /** Reveal one street exactly as the site does: cards arrive face down, then turn 150 ms apart. */
  async reveal(street: Street, runningToken?: number): Promise<void> {
    const token = runningToken ?? ++this.token;
    if (street === 'deal') { this.giveCards(); this.render(); return; }
    const range = street === 'flop' ? [0, 3] : street === 'turn' ? [3, 4] : [4, 5];
    const added: ReplicaCard[] = BOARD.slice(range[0], range[1]).map((value) => ({ value, flipped: false }));
    this.state.board = [...this.state.board.slice(0, range[0]), ...added];
    if (this.double) { const under = SECOND.slice(range[0], range[1]).map((value): ReplicaCard => ({ value, flipped: false })); this.state.second = [...(this.state.second ?? []).slice(0, range[0]), ...under]; added.push(...under); }
    this.render();
    for (const card of added) {
      if (!await this.sleep(150, token)) return;
      card.flipped = true;
      this.render();
    }
  }

  /**
   * One step of the win celebration, on its own: the river is out, then the pot is
   * awarded. 1–3 are someone else's small, medium and big pot, 4 an all-in they win
   * with their winning cards lifted, 5 your own full house.
   */
  async showdown(step: 1 | 2 | 3 | 4 | 5, settle?: () => void): Promise<void> {
    const token = ++this.token;
    this.clear();
    const mine = step === 5, n = this.state.seats.length;
    const hero = this.state.seats[0]!, villain = this.state.seats[Math.min(2, n - 1)]!;
    const board = mine ? ['Kd', '7c', '7h', '3s', '9d'] : BOARD;
    const heroCards = mine ? ['Ks', 'Kh'] : HERO;
    this.state.seats.forEach((seat, index) => { seat.cards = index === 0 ? heroCards.map((value) => ({ value, flipped: true })) : [{}, {}]; });
    this.state.board = board.map((value) => ({ value, flipped: true }));
    // Pots in big blinds at 10/20: 10, 30 and 100 big blinds, an all-in, your 62.
    const pot = [0, 200, 600, 2000, 1800, 1240][step]!;
    this.state.pot = pot;
    if (step === 4) villain.stack = 0;
    this.render();
    // The table is read at rest first, so the board is not dealt again.
    settle?.();
    if (!await this.sleep(700, token)) return;
    const winner = mine ? hero : villain;
    winner.winner = true;
    winner.gained = pot;
    winner.stack += pot;
    if (step === 4) {
      // The site turns the winner's cards up and lifts the ones that make the hand.
      villain.cards = VILLAIN.map((value) => ({ value, flipped: true, up: true }));
      villain.handMessage = 'Two Pair';
      this.state.board = this.state.board.map((card) => ({ ...card, up: card.value === 'Kh' || card.value === 'Qd' ? true : undefined, hide: !(card.value === 'Kh' || card.value === 'Qd') }));
    }
    if (mine) {
      hero.handMessage = 'Full House';
      hero.cards = heroCards.map((value) => ({ value, flipped: true, up: true }));
      this.state.board = this.state.board.map((card) => ({ ...card, up: ['Kd', '7c', '7h'].includes(card.value!) ? true : undefined, hide: !['Kd', '7c', '7h'].includes(card.value!) }));
    }
    this.state.pot = 0;
    this.state.potGone = true;
    this.render();
    if (!await this.sleep(3200, token)) return;
    const reset = this.fresh(n, this.state.orientation);
    this.state.seats.forEach((seat, index) => { seat.stack = reset.seats[index]!.stack; });
  }

  /**
   * A complete hand: blinds, deal, a raise, a bet, a street everybody checks, an all-in and a
   * showdown. The page changes the way the real one does: a clock stops the moment somebody
   * acts, whoever closes a street stays lit until the bets are swept, what nobody called comes
   * back with them, and you cannot check while there is a bet to call.
   */
  async playHand(pace = 1): Promise<boolean> {
    const token = ++this.token;
    const wait = (ms: number): Promise<boolean> => this.sleep(ms / pace, token);
    const state = this.state, n = state.seats.length;
    const step = async (ms: number, change: () => void): Promise<boolean> => { change(); this.render(); return wait(ms); };
    const put = (seat: ReplicaSeat): number => (typeof seat.bet === 'number' ? seat.bet : 0), top = (): number => Math.max(0, ...state.seats.map(put));
    const act = async (index: number, ms: number, change: (seat: ReplicaSeat) => void): Promise<boolean> => {
      const seat = this.seat(index), owed = Math.min(seat.stack, top()) - put(seat);
      for (const other of state.seats) { other.deciding = false; other.timer = undefined; }
      seat.deciding = true;
      state.decisions = seat.you ? { attention: true, buttons: [
        ...(owed > 0 ? [{ label: `Call ${owed}`, kind: 'call' as const, color: 'green' as const }] : []), { label: 'Raise', kind: 'raise', color: 'green' },
        { label: 'Check', kind: 'check', color: 'green', disabled: owed > 0 }, { label: 'Fold', kind: 'fold', color: 'red' },
      ] } : undefined;
      // Fifteen seconds, and as many again of extra time.
      for (let gone = 0; gone < ms; gone += 100) { const left = 50 - (gone / 30000) * 100; seat.timer = { normal: left, bank: 50 }; this.render(); if (!await wait(Math.min(100, ms - gone))) return false; }
      change(seat);
      seat.timer = undefined;
      state.decisions = undefined;
      this.render();
      return wait(260);
    };
    /** Everything in front of the players goes to the middle, less what nobody could call. */
    const collect = (): void => {
      const bets = state.seats.map(put).sort((a, b) => b - a), most = bets[0] ?? 0, called = bets[1] ?? 0;
      for (const seat of state.seats) {
        const paid = put(seat) === most && most > called ? called : put(seat);
        state.pot += paid; seat.stack -= paid; seat.bet = undefined; seat.deciding = false;
      }
    };
    const sweep = (): Promise<boolean> => step(700, collect);

    // New hand: the button moves on, everything is cleared.
    this.hand++;
    const dealerIndex = (this.hand + n - 1) % n;
    const sb = n === 2 ? dealerIndex : dealerIndex + 1, bb = sb + 1;
    if (!await step(650, () => { this.clear(); state.dealer = this.seat(dealerIndex).position; })) return false;
    if (!await step(450, () => { this.seat(sb).bet = 10; this.seat(bb).bet = 20; })) return false;
    if (!await step(1900, () => this.giveCards())) return false;

    // Pre-flop: one player raises, you call, and one more comes along.
    const order = Array.from({ length: n }, (_, index) => bb + 1 + index), after = Array.from({ length: n }, (_, index) => dealerIndex + 1 + index);
    const villain = order.find((index) => index % n !== 0) ?? 1, isVillain = (index: number): boolean => index % n === villain % n;
    const third = order.find((index) => index % n !== 0 && !isVillain(index) && index % n !== sb % n && index % n !== bb % n);
    /** Those still in, in this order. */
    const live = (from: readonly number[]): number[] => from.filter((index) => !this.seat(index).folded);
    let raised = false;
    for (const index of order) {
      const seat = this.seat(index), raises = isVillain(index);
      if (!await act(index, seat.you ? 1100 : 620, (target) => { if (raises) target.bet = 60; else if (target.you) target.bet = raised ? 60 : 20; else if (index % n === (third ?? -1) % n) target.bet = 60; else target.folded = true; })) return false;
      raised ||= raises;
    }
    // Whoever only had to match the blind now has the raise to call.
    for (const index of live(order)) if (put(this.seat(index)) < top()) { if (!await act(index, 900, (target) => { target.bet = top(); })) return false; }
    if (!await wait(380) || !await sweep()) return false;

    // Flop: checked to the raiser, who bets; you call.
    await this.reveal('flop', token);
    if (token !== this.token || !await wait(2100)) return false;
    const first = live(after), turnOf = first.findIndex(isVillain);
    for (const index of [...first, ...first.slice(0, turnOf)]) {
      const seat = this.seat(index), bet = top();
      if (!await act(index, seat.you ? 1000 : 560, (target) => { if (isVillain(index)) target.bet = 140; else if (!bet) target.bet = 'check'; else if (target.you) target.bet = bet; else target.folded = true; })) return false;
    }
    if (!await wait(320) || !await sweep()) return false;

    // Turn: checked round.
    await this.reveal('turn', token);
    if (token !== this.token || !await wait(1500)) return false;
    for (const index of live(after)) if (!await act(index, this.seat(index).you ? 1000 : 600, (target) => { target.bet = 'check'; })) return false;
    if (!await wait(640) || !await sweep()) return false;

    // River: the raiser puts it all in, and you call.
    await this.reveal('river', token);
    if (token !== this.token || !await wait(2300)) return false;
    const villainSeat = this.seat(villain), hero = state.seats[0]!, last = live(after);
    if (!isVillain(last[0]!)) { if (!await act(0, 900, (target) => { target.bet = 'check'; })) return false; }
    if (!await act(villain, 900, (target) => { target.bet = target.stack; })) return false;
    if (!await act(0, 1500, (target) => { target.bet = Math.min(target.stack, villainSeat.stack); })) return false;
    if (!await wait(500)) return false;

    // Showdown: the bets go in as the cards are turned over.
    const other = this.omaha ? [...LOSER, '3c', '2d'] : LOSER, own = this.omaha ? [...HERO, ...OMAHA] : HERO, best = [...HERO, 'As', 'Kh', 'Qd'], mark = (value: string): ReplicaCard => ({ value, flipped: true, up: best.includes(value), hide: !best.includes(value) });
    if (!await step(2200, () => {
      collect();
      villainSeat.cards = other.map((value) => ({ value, flipped: true }));
      villainSeat.handMessage = 'Pair';
      hero.handMessage = 'Pair';
    })) return false;
    const prize = state.pot;
    if (!await step(5200, () => {
      hero.winner = true;
      hero.gained = prize;
      hero.stack += prize;
      hero.cards = own.map(mark);
      villainSeat.cards = other.map((value) => ({ value, flipped: true, hide: value !== 'Kd' }));
      villainSeat.busted = villainSeat.stack <= 0;
      state.board = state.board.map((card) => mark(card.value!));
      state.pot = 0;
      state.potGone = true;
    })) return false;
    // Stacks reset so the demo can run forever without anyone going broke.
    const reset = this.fresh(n, state.orientation);
    state.seats.forEach((seat, index) => { seat.stack = reset.seats[index]!.stack; seat.busted = false; });
    return true;
  }
}
