import { BoxGeometry, ConeGeometry, Group, Mesh, MeshStandardMaterial, Quaternion, Vector3, type Scene } from 'three';
import type { Assets, SalonManifest } from '../engine/assets';
import { castFor } from '../game/casting';
import type { Cast, Director } from '../game/director';
import type { Sound } from '../audio/foley';
import { betAside, betOf, boardSpot, cardsOf, LAYOUT, reach, stackOf } from '../game/seating';
import { smooth } from '../game/show';
import type { View } from '../game/view';
import { CARD } from '../props/cards';
import { HANDS, type Body, type Grip } from './body';
import { openClips, type Clip, type PeopleManifest } from './motion';
import { dress } from './wardrobe';

const BASE = ['neutral', 'neutral2', 'relaxed', 'waiting'] as const, ASIDES = ['look', 'face', 'scratch', 'roll', 'thoughtful', 'shrug'] as const;
/** Where your cards come up to when you look at them: low enough to leave the board in view. */
/** How far apart cards sit when `count` of them are fanned in your hands. */
export const fanned = (count: number): number => Math.min(0.074, 0.2 / Math.max(1, count - 1));
export const HOLD = new Vector3(0.062, 0.89, 0.5);
/** How far behind the rail the hips are, and how much the cushions add to the captured chair. */
const SIT = { back: 0.335, lift: 0.045 };
const pick = <T>(from: readonly T[]): T => from[Math.floor(Math.random() * from.length)]!;
const inward = (seat: { nx: number; nz: number }): Vector3 => new Vector3(-seat.nx, 0, -seat.nz);

interface Guest {
  name: string; face: number; body: Body; state: 'seated' | 'arriving' | 'leaving'; aside: number; glance: number; busy: number;
  /** Where they are along their walk, while they are walking. */
  walk?: { path: Vector3[]; at: number; length: number; then(): void };
}

/** Everyone else in the room: the people in the chairs and the dealer. */
export class Crowd implements Omit<Cast, 'regard'> {
  private readonly guests = new Map<number, Guest>();
  private readonly spares = new Map<number, Body[]>();
  private readonly arriving = new Set<Promise<void>>();
  private clips = new Map<string, Clip>();
  private people: PeopleManifest | undefined;
  private dealer: Body | undefined;
  private time = 0;
  private view: View | undefined;
  /** Your own arms: the same rig as everyone else, seen from inside. */
  private you: Guest | undefined;
  private peeking = 0;
  /** Something everybody has just turned to look at. */
  private scene_: { at: Vector3; until: number } | undefined;
  private readonly wanted = new Map<number, string>();
  private disposed = false;

  constructor(private readonly assets: Assets, private readonly manifest: SalonManifest, private readonly scene: Scene, private readonly director: () => Director, private readonly size: number, private readonly cue: (name: Sound, x: number, z: number, strength?: number) => void = () => {}) {}

  async open(): Promise<void> {
    const [people, motion] = await Promise.all([this.assets.file<PeopleManifest>('people/people.json', 'json'), this.assets.file<ArrayBuffer>('people/motion.bin', 'arrayBuffer')]);
    this.people = people; this.clips = openClips(people, motion); const dealer = await dress(this.assets, people, people.dealer, Math.max(this.size, 1024)); if (this.disposed) return;
    const at = this.manifest.dealer; dealer.root.position.set(at.x + at.nx * 0.13, 0, at.z + at.nz * 0.13); dealer.root.rotation.y = Math.atan2(-at.nx, -at.nz); dealer.play(this.clips.get('stand'), { loop: true, at: 1 }); dealer.lean = 0.1; dealer.stoop = 1.05; dealer.attention = 0.8;
    this.dealer = dealer; this.scene.add(dealer.root); this.bowTie(dealer); this.holdDeck(dealer); dealer.update(0.016);
    const arms = await dress(this.assets, people, people.arms, this.size >= 1024 ? 2048 : 1024); if (this.disposed) return;
    // Your shoulders belong just behind your eyes, a little closer in than the others sit.
    this.toChair(0, arms, 0.215); arms.lift = SIT.lift + 0.01; arms.lean = 0.02; arms.stoop = 0.06; arms.elastic = 0.75; arms.play(this.clips.get('neutral'), { loop: true, at: 2 }); for (const mesh of arms.meshes) mesh.castShadow = true;
    arms.left.weight = arms.right.weight = 1; arms.left.elbow = new Vector3(-0.7, -0.65, 0.2); arms.right.elbow = new Vector3(0.7, -0.65, 0.2); this.you = { name: 'you', face: -1, body: arms, state: 'seated', aside: 1e9, glance: 1e9, busy: 0 }; this.pose(this.you, 0);
  }

  private bowTie(dealer: Body): void {
    const neck = dealer.bones.get('Spine2'), head = dealer.bones.get('Neck'); if (!neck || !head) return;
    const satin = this.assets.own(new MeshStandardMaterial({ color: 0x0b0a0c, roughness: 0.38 })), tie = new Group(), wing = this.assets.own(new ConeGeometry(0.03, 0.062, 4, 1)), knot = this.assets.own(new BoxGeometry(0.02, 0.025, 0.02));
    for (const side of [-1, 1]) { const mesh = new Mesh(wing, satin); mesh.rotation.set(0, Math.PI / 4, side * Math.PI / 2); mesh.scale.set(1, 1, 0.5); mesh.position.x = side * 0.031; tie.add(mesh); } tie.add(new Mesh(knot, satin));
    dealer.root.updateWorldMatrix(true, true); const at = head.getWorldPosition(new Vector3()), forward = new Vector3(0, 0, 1).applyQuaternion(dealer.root.quaternion);
    tie.position.copy(at).addScaledVector(forward, 0.088); tie.position.y -= 0.034; tie.rotation.set(0.2, dealer.root.rotation.y, 0); this.scene.add(tie); tie.updateMatrixWorld(); neck.attach(tie);
  }
  private holdDeck(dealer: Body): void {
    const stock = this.director().stock, back = stock.backing.clone(); back.onBeforeCompile = () => {}; back.customProgramCacheKey = () => 'salon-deck'; this.assets.own(back);
    const edge = this.assets.own(new MeshStandardMaterial({ color: 0xcfc8b6, roughness: 0.8 })), geometry = this.assets.own(new BoxGeometry(CARD.width, 0.024, CARD.height)), deck = new Group(), pack = new Mesh(geometry, [edge, edge, back, back, edge, edge]); pack.castShadow = true; deck.add(pack); this.pack = pack;
    // The same deck cut in two, for riffling on the cloth.
    const half = this.assets.own(new BoxGeometry(CARD.height, 0.012, CARD.width)); for (const side of [-1, 1]) { const mesh = new Mesh(half, [edge, edge, back, back, edge, edge]); mesh.castShadow = true; mesh.visible = false; mesh.userData.side = side; this.halves.push(mesh); this.scene.add(mesh); }
    // It sits in his left hand and goes where the hand goes: long side along the fingers, back outwards.
    deck.position.set(0.082, 0.036, 0.004); deck.rotation.set(0, Math.PI / 2 + 0.18, 0); (dealer.bones.get('L_Hand') ?? this.scene).add(deck);
    const { left, right } = dealer, spot = LAYOUT.deck, rail = this.manifest.dealer.z;
    left.at.set(spot.x + 0.03, 0.845, spot.z - 0.095); left.along.set(-0.42, -0.06, 0.9); left.palm.set(-0.22, 0.95, 0.1); left.curl = HANDS.deck; left.weight = 1; left.elbow = new Vector3(0.55, -0.6, -0.3);
    right.at.set(-0.27, 0.80, rail + 0.30); right.along.set(0.35, -0.12, 0.93); right.palm.set(0.1, -1, 0); right.curl = HANDS.rest; right.weight = 1; right.elbow = new Vector3(-0.55, -0.6, -0.3);
    this.rest.at.copy(right.at); this.rest.along.copy(right.along); this.rest.palm.copy(right.palm); this.held.at.copy(left.at); this.held.along.copy(left.along); this.held.palm.copy(left.palm);
  }
  private pack: Mesh | undefined;
  private readonly halves: Mesh[] = [];
  private readonly held = { at: new Vector3(), along: new Vector3(), palm: new Vector3() };
  private readonly rest = { at: new Vector3(), along: new Vector3(), palm: new Vector3() };

  /* ---- who is here ---- */
  /** Match the chairs to the page. `arrive` walks newcomers in; otherwise they are simply already there. */
  seat(view: View, arrive = false): void {
    // Seen from another chair, everyone is simply somewhere else: nobody should get up and walk round to it.
    if (this.view && (this.view.viewpoint !== view.viewpoint || this.view.spectator !== view.spectator)) { for (const [chair, guest] of [...this.guests]) this.gone(chair, guest); this.wanted.clear(); arrive = false; }
    this.view = view;
    for (const [chair, guest] of this.guests) { const sitter = view.sitters.get(chair); if (guest.state !== 'leaving' && (!sitter || sitter.name !== guest.name)) this.leave(chair); }
    for (const sitter of view.sitters.values()) if (!sitter.you && this.wanted.get(sitter.chair) !== sitter.name && this.guests.get(sitter.chair)?.name !== sitter.name) this.expect(sitter.chair, sitter.name, arrive);
  }
  private expect(chair: number, name: string, arrive: boolean): void { const coming = this.welcome(chair, name, arrive); this.arriving.add(coming); void coming.finally(() => this.arriving.delete(coming)); }
  private async welcome(chair: number, name: string, arrive: boolean): Promise<void> {
    const people = this.people; if (!people) return;
    this.wanted.set(chair, name);
    const taken = new Set([...this.guests.values()].map((guest) => guest.face)), face = castFor(name, people.cast.length, taken);
    // Hold the face straight away: several people can be loading at once.
    const holder = { name, face, state: 'arriving', loading: true } as unknown as Guest; const before = this.guests.get(chair); if (before) this.gone(chair, before); this.guests.set(chair, holder);
    const body = await this.dressed(face).catch(() => undefined);
    this.wanted.delete(chair);
    if (!body || this.disposed) return; if (this.guests.get(chair) !== holder) { this.spare(face).push(body); return; }
    const guest: Guest = { name, face, body, state: 'seated', aside: 6 + Math.random() * 14, glance: Math.random() * 2, busy: 0 }; this.guests.set(chair, guest);
    body.inPlace = false; body.lift = SIT.lift + (body.legs > 1 ? 0.02 : 0); body.left.weight = body.right.weight = 0; body.lean = 0.05 + Math.random() * 0.06; body.root.visible = true; this.scene.add(body.root);
    if (arrive) this.walkIn(chair, guest); else { this.toChair(chair, body); const clip = this.clips.get(pick(BASE))!; body.play(clip, { loop: true, at: Math.random() * clip.length * 0.8, speed: 0.92 + Math.random() * 0.14 }); }
  }
  /** Somebody who has left is kept for the next person with that face. When a table outnumbers the cast, two people share a face but never a body. */
  private async dressed(face: number): Promise<Body> {
    const idle = this.spare(face).pop(); if (idle) return idle;
    const people = this.people!, spec = people.cast[face]!, body = await dress(this.assets, people, spec, this.size); body.legs = spec.hip / 0.8952; return body;
  }
  private spare(face: number): Body[] { let list = this.spares.get(face); if (!list) this.spares.set(face, list = []); return list; }
  /** Everyone at the table is in their chair, or `limit` milliseconds have gone by. */
  async settled(limit: number): Promise<void> { await Promise.race([Promise.allSettled([...this.arriving]), new Promise((resolve) => setTimeout(resolve, limit))]); }
  private toChair(chair: number, body: Body, back = SIT.back): void { const seat = this.manifest.seats[chair]!; body.root.position.set(seat.x + seat.nx * back, 0, seat.z + seat.nz * back); body.root.rotation.set(0, Math.atan2(-seat.nx, -seat.nz), 0); }
  private gone(chair: number, guest: Guest): void { if (guest.body?.root.parent) { guest.body.root.removeFromParent(); this.spare(guest.face).push(guest.body); } if (this.guests.get(chair) === guest) this.guests.delete(chair); }

  /** Round the outside of the chairs, the short way, between the door and a seat. */
  private route(chair: number, stand: Vector3): Vector3[] {
    const { a, b } = this.manifest.table, door = new Vector3(0, 0, 3.55), points = [door, new Vector3(0, 0, 3.0)], from = Math.PI / 2, to = Math.atan2(stand.z / (b + 1.15), stand.x / (a + 1.15)); let sweep = to - from; while (sweep > Math.PI) sweep -= Math.PI * 2; while (sweep < -Math.PI) sweep += Math.PI * 2;
    const steps = Math.max(1, Math.round(Math.abs(sweep) / 0.35)); for (let i = 1; i <= steps; i++) { const t = from + (sweep * i) / steps; points.push(new Vector3(Math.cos(t) * (a + 1.15), 0, Math.sin(t) * (b + 1.15))); } points.push(stand); void chair; return points;
  }
  private walkIn(chair: number, guest: Guest): void {
    const { body } = guest, sit = this.clips.get('sitdown'), walk = this.clips.get('walk'); if (!sit || !walk) { this.toChair(chair, body); return; }
    // The captured sit-down travels; stand where it has to begin so it ends in the chair.
    const seat = this.manifest.seats[chair]!, turn = Math.atan2(-seat.nx, -seat.nz), end = new Vector3(); sit.sample(sit.length, this.junk, end); end.y = 0; end.applyAxisAngle(new Vector3(0, 1, 0), turn);
    const stand = new Vector3(seat.x + seat.nx * SIT.back, 0, seat.z + seat.nz * SIT.back).sub(end), path = this.route(chair, stand); guest.state = 'arriving'; body.gaze = undefined; body.lean = 0;
    body.inPlace = true; body.play(walk, { loop: true, fade: 0.01 }); this.travel(guest, path, () => {
      body.inPlace = false;       body.root.position.copy(stand); body.root.rotation.y = turn; body.play(sit, { fade: 0.45 }); this.cue('chair', seat.x, seat.z, 0.8);
      setTimeoutIn(this.timers, this.time + sit.length - 0.1, () => { if (this.guests.get(chair) !== guest) return; guest.state = 'seated'; this.toChair(chair, body); body.lean = 0.07; body.performer.play(this.clips.get(pick(BASE))!, { loop: true, fade: 0.01 }); });
    });
  }
  private readonly junk = Array.from({ length: 64 }, () => new Quaternion());
  private readonly timers: { at: number; run(): void }[] = [];
  private travel(guest: Guest, path: Vector3[], then: () => void): void { let length = 0; for (let i = 1; i < path.length; i++) length += path[i]!.distanceTo(path[i - 1]!); guest.walk = { path, at: 0, length, then }; }
  join(chair: number): void { const view = this.director().view; if (view && view.viewpoint === this.view?.viewpoint) { this.view = view; const sitter = view.sitters.get(chair); if (sitter && !sitter.you && this.guests.get(chair)?.name !== sitter.name) this.expect(chair, sitter.name, true); } }
  leave(chair: number): void {
    const guest = this.guests.get(chair); if (!guest || guest.state === 'leaving') return; if (!guest.body || guest.state === 'arriving') { this.gone(chair, guest); return; }
    const { body } = guest, rise = this.clips.get('standup'), walk = this.clips.get('walk'); guest.state = 'leaving'; body.gaze = undefined; body.lean = 0; body.left.weight = body.right.weight = 0; if (!rise || !walk) { this.gone(chair, guest); return; }
    const from = this.manifest.seats[chair]!; this.cue('chair', from.x, from.z, 0.7); body.play(rise, { fade: 0.35 }); setTimeoutIn(this.timers, this.time + rise.length - 0.05, () => {
      const hips = new Vector3(); rise.sample(rise.length, this.junk, hips); hips.y = 0; const stand = body.root.localToWorld(hips); body.root.position.copy(stand); body.inPlace = true; body.play(walk, { loop: true, fade: 0.3 }); this.travel(guest, this.route(chair, stand).reverse(), () => this.gone(chair, guest));
    });
  }

  /* ---- what they do ---- */
  /** Your hands at rest on the cloth, and round your cards when you are looking at them. */
  private pose(you: Guest, peek: number): void {
    const { left, right } = you.body, { top } = this.manifest.table, z = this.manifest.seats[0]!.z, p = smooth(peek), t = this.time, set = (hold: Grip, restAt: Vector3, restAlong: Vector3, restPalm: Vector3, at: Vector3, along: Vector3, palm: Vector3): void => { hold.at.lerpVectors(restAt, at, p); hold.at.y += Math.sin(p * Math.PI) * 0.012; hold.at.x += (hold === left ? -1 : 1) * Math.sin(p ** 1.9 * Math.PI) * 0.12; hold.at.addScaledVector(facing, -Math.sin(p ** 2.4 * Math.PI) * 0.055); hold.along.lerpVectors(restAlong, along, p).normalize(); hold.palm.lerpVectors(restPalm, palm, p).normalize(); hold.weight = 1; };
    const breathe = Math.sin(t * 1.3) * 0.0012;
    // The hands part, the cards come up between them, and they close.
    // Fingers behind the cards, thumbs in front, wrists low and to the sides: all measured from the cards, which tilt to face your eyes.
    const wide = this.fan;
    const facing = this.facing.subVectors(this.eye, HOLD).setX(0).normalize(), up = this.above.set(0, facing.z, -facing.y), frame = (x: number, u: number, f: number): Vector3 => new Vector3(x, 0, 0).addScaledVector(up, u).addScaledVector(facing, f);
    for (const [hold, side, restAt] of [[left, -1, new Vector3(-0.115, top + 0.052 + breathe, z - 0.30)], [right, 1, new Vector3(0.265, top + 0.052 - breathe, z - 0.31)]] as const) {
      set(hold, restAt, new Vector3(-side * 0.32, -0.17, -0.93), new Vector3(-side * 0.15, -0.98, 0), frame(side * (0.157 + wide), -0.05, -0.082).add(HOLD), frame(-side * 0.84, 0.5, -0.28), frame(-side * 0.1, 0, 1));
      hold.curl = p > 0.5 ? HANDS.cards : HANDS.rest; (hold.thumb ??= new Vector3()).copy(frame(side * (0.052 + wide), -0.012, 0.014)).add(HOLD); hold.press = Math.max(0, p * 1.6 - 0.6);
    }
  }
  /** 0–1: how far you have your cards lifted. */
  peek(amount: number, eye: Vector3, count = 2): void { this.peeking = amount; this.eye.copy(eye); if (count) this.fan = (fanned(count) * (count - 1) - fanned(2)) / 2; }
  /** How much further apart your hands are than round two cards. */
  private fan = 0;
  private readonly eye = new Vector3(0, 1.29, 1.2);
  private readonly facing = new Vector3();
  private readonly above = new Vector3();

  private guest(chair: number): Guest | undefined {
    if (chair === 0 && this.you && this.view && !this.view.spectator) return this.you; const guest = this.guests.get(chair); return guest?.body && guest.state === 'seated' ? guest : undefined; }
  /** Run a hand through a list of places on the show's clock: [seconds, where, finger shape]. */
  private hand(body: Body, side: 'left' | 'right', delay: number, stops: [number, Vector3, readonly number[]][], along: Vector3, palm = new Vector3(0, -1, 0), release = 0.35): number {
    const hold: Grip = body[side], show = this.director().show; let from: Vector3 | undefined, at = delay; const base = hold.weight, keep = { at: hold.at.clone(), along: hold.along.clone(), palm: hold.palm.clone(), curl: hold.curl };
    stops.forEach(([length, to, curl], index) => {
      show.add(at, length, (t) => {
        const p = smooth(t);
        if (index === 0) { from ??= base > 0.5 ? hold.at.clone() : to.clone(); hold.weight = Math.max(base, p); hold.at.lerpVectors(from, to, base > 0.5 ? p : 1); } else { hold.weight = 1; const start = stops[index - 1]![1]; hold.at.lerpVectors(start, to, p); }
        hold.along.copy(along); hold.palm.copy(palm); hold.curl = curl;
      }); at += length;
    });
    const last = stops.at(-1)![1]; show.add(at, release, (t) => { const p = smooth(t); if (base > 0.5) { hold.at.lerpVectors(last, keep.at, p); hold.along.lerpVectors(along, keep.along, p); hold.palm.lerpVectors(palm, keep.palm, p); hold.curl = keep.curl; hold.weight = 1; } else hold.weight = 1 - p; });
    return at + release;
  }
  private spot(chair: number, deep: number, right: number, y: number): Vector3 { const at = reach(this.manifest.seats[chair]!, deep, right); return new Vector3(at.x, this.manifest.table.top + y, at.z); }

  bet(chair: number, delay: number, big: boolean): void {
    const guest = this.guest(chair); if (!guest) return; const along = inward(this.manifest.seats[chair]!).setY(-0.32).normalize(), { inward: deep, right: aside } = stackOf(chair), stack = this.spot(chair, deep - 0.09, aside, 0.055), put = this.spot(chair, betOf(chair) - 0.095, betAside(chair) + 0.01, 0.05);
    guest.busy = this.time + delay + 1.7;
    // Your chips are at your left hand.
    const near = chair === 0 ? 'left' : 'right', end = this.hand(guest.body, near, delay, [[0.3, stack, HANDS.push], [0.42, put, HANDS.push], [0.16, put.clone().setY(put.y + 0.03), HANDS.flat]], along);
    if (big && chair !== 0) { const l = this.spot(chair, LAYOUT.stack - 0.09, LAYOUT.stackRight - 0.16, 0.055), to = this.spot(chair, betOf(chair) - 0.095, -0.11, 0.05); this.hand(guest.body, 'left', delay, [[0.3, l, HANDS.push], [0.42, to, HANDS.push], [0.16, to, HANDS.flat]], along); } void end;
  }
  check(chair: number, delay: number): void {
    const guest = this.guest(chair); if (!guest) return; const along = inward(this.manifest.seats[chair]!).setY(-0.5).normalize(), up = this.spot(chair, 0.33, 0.12, 0.075), down = this.spot(chair, 0.33, 0.12, 0.045);
    guest.busy = this.time + delay + 1.3; this.hand(guest.body, 'right', delay, [[0.28, up, HANDS.tap], [0.07, down, HANDS.tap], [0.09, up, HANDS.tap], [0.07, down, HANDS.tap], [0.1, up, HANDS.tap]], along);
  }
  fold(chair: number, delay: number): void {
    const guest = this.guest(chair); if (!guest) return; const along = inward(this.manifest.seats[chair]!).setY(-0.3).normalize(), cards = this.spot(chair, cardsOf(chair) - 0.1, 0.0, 0.04), away = this.spot(chair, cardsOf(chair) + 0.09, -0.03, 0.045);
    guest.busy = this.time + delay + 1.3; this.hand(guest.body, 'right', delay, [[0.28, cards, HANDS.flat], [0.24, away, HANDS.flat]], along);
  }
  win(chair: number, delay: number): void {
    const guest = this.guest(chair); if (!guest) return; const along = inward(this.manifest.seats[chair]!).setY(-0.35).normalize(), out_ = (r: number): Vector3 => this.spot(chair, betOf(chair), r, 0.06), home = (r: number): Vector3 => this.spot(chair, stackOf(chair).inward - 0.04, chair === 0 ? r - 0.36 : r, 0.055);
    guest.busy = this.time + delay + 1.6; this.hand(guest.body, 'right', delay, [[0.4, out_(0.17), HANDS.cup], [0.55, home(0.2), HANDS.cup]], along); this.hand(guest.body, 'left', delay, [[0.4, out_(-0.08), HANDS.cup], [0.55, home(0.02), HANDS.cup]], along);
  }
  private pitching = 0;
  pitch(chair: number, delay: number): void {
    const { dealer } = this; if (!dealer) return; const deck = this.deckTop(), to = this.manifest.seats[chair]!, away = new Vector3(to.x - deck.x, 0, to.z - deck.z).normalize(), out_ = deck.clone().addScaledVector(away, 0.17).setY(deck.y - 0.012), along = new Vector3(away.x * 0.6 + 0.25, -0.12, Math.max(0.25, away.z)).normalize(), show = this.director().show, hold = dealer.right, mine = ++this.pitching;
    show.add(Math.max(0, delay - 0.07), 0.07, (t) => { hold.at.lerp(deck, smooth(t)); hold.curl = HANDS.pinch; hold.along.lerp(along, t); });
    show.add(delay, 0.11, (t) => { hold.at.lerpVectors(deck, out_, smooth(t)); hold.curl = t < 0.6 ? HANDS.pinch : HANDS.flat; }, () => { show.add(0.12, 0.4, (t) => { if (mine === this.pitching) this.settleRight(t); }); });
    this.glance(this.director().surfacePoint(to.x * 0.6, to.z * 0.6), 0.4);
  }
  private settleRight(t: number): void { const hold = this.dealer!.right, p = smooth(t) * 0.35; hold.at.lerp(this.rest.at, p); hold.along.lerp(this.rest.along, p); hold.palm.lerp(this.rest.palm, p); hold.curl = HANDS.rest; }
  private deckTop(): Vector3 { return new Vector3(LAYOUT.deck.x - 0.02, 0.862, LAYOUT.deck.z - 0.07); }
  street(cards: number, delay: number, from: number): void {
    const { dealer } = this; if (!dealer) return; const first = boardSpot(from), top = this.manifest.table.top, deck = this.deckTop(), along = new Vector3(0.12, -0.35, 0.93), near = (x: number, z: number, y = 0.055): Vector3 => new Vector3(x, top + y, Math.min(z, LAYOUT.deck.z + 0.36));
    this.hand(dealer, 'right', Math.max(0, delay - 0.2), [[0.16, deck, HANDS.pinch], [0.3, near(first.x, first.z - 0.14), HANDS.pinch], [0.2, near(first.x + 0.03, first.z - 0.14, 0.09), HANDS.hold], ...(cards > 1 ? [[0.42, near(first.x + 0.24, first.z - 0.14), HANDS.flat] as [number, Vector3, readonly number[]]] : [])], along, undefined, 0.5);
    this.everyone(new Vector3(first.x, top, first.z), 2.2);
  }
  gather(delay: number): void {
    const { dealer } = this; if (!dealer) return; const top = this.manifest.table.top + 0.055, along = new Vector3(0.45, -0.25, 0.86);
    this.hand(dealer, 'right', delay, [[0.3, new Vector3(-0.36, top, LAYOUT.pot.z - 0.07), HANDS.cup], [0.45, new Vector3(-0.09, top, LAYOUT.pot.z - 0.1), HANDS.cup]], along, new Vector3(0.75, -0.6, 0), 0.5);
  }
  /** Break the pot down: the dealer's free hand goes back to the middle for each pile and draws it out to its place. */
  cut(spots: { x: number; z: number }[], delay: number, begin: number, beat: number): void {
    const { dealer } = this; if (!dealer) return; const top = this.manifest.table.top + 0.055, behind = LAYOUT.pot.z - 0.09, middle = new Vector3(LAYOUT.pot.x, top, behind);
    this.hand(dealer, 'right', delay, [[begin, middle, HANDS.cup], ...spots.flatMap(({ x }, index): [number, Vector3, readonly number[]][] => [[beat * 0.3, index ? middle.clone().lerp(new Vector3(spots[index - 1]!.x, top, behind), 0.25).setY(top + 0.02) : middle, HANDS.cup], [beat * 0.7, new Vector3(x, top, behind), HANDS.push]])], new Vector3(0.1, -0.3, 0.95), undefined, 0.5);
    this.everyone(new Vector3(LAYOUT.pot.x, this.manifest.table.top, LAYOUT.pot.z), begin + beat * spots.length + 0.4);
  }
  push(chair: number, delay: number, from: { x: number; z: number } = LAYOUT.pot): void {
    const { dealer } = this; if (!dealer) return; const seat = this.manifest.seats[chair]!, top = this.manifest.table.top + 0.055, away = new Vector3(seat.x - from.x, 0, seat.z - from.z).normalize(), start = new Vector3(from.x, top, from.z - 0.1), end = start.clone().addScaledVector(away, 0.24); end.z = Math.min(end.z, -0.08);
    this.hand(dealer, 'right', delay, [[0.3, start, HANDS.push], [0.5, end, HANDS.push]], away.clone().setY(-0.25).setZ(Math.max(0.2, away.z)).normalize(), undefined, 0.5); this.everyone(new Vector3(seat.x, 1.2, seat.z), 1.6);
  }

  allIn(chair: number, delay: number): void { this.director().show.at(delay, () => this.everyone(this.spot(chair, 0.2, 0, 0.45), 2.6)); }
  /** Cut, riffle, square, and back into the hand. The whole thing fits the time it is given. */
  shuffle(delay: number, length: number): void {
    const { dealer, pack } = this; if (!dealer || !pack) return; const { left, right } = dealer, top = this.manifest.table.top, z = LAYOUT.deck.z + 0.05, rounds = length > 1.4 ? 2 : 1, show = this.director().show, from = [new Vector3(), new Vector3()], along = [new Vector3(), new Vector3()];
    show.add(delay, length, (t) => {
      if (t < 0.18) { if (pack.visible && t < 0.09) { from[0]!.copy(left.at); from[1]!.copy(right.at); along[0]!.copy(left.along); along[1]!.copy(right.along); } } const down = smooth(t / 0.18), away = smooth((t - 0.86) / 0.14), on = t > 0.13 && t < 0.9; pack.visible = !on;
      // Within the middle stretch: ends lifted, let fall into each other, pushed home.
      const run = Math.min(0.9999, Math.max(0, (t - 0.18) / 0.66)) * rounds, r = run % 1, fall = smooth(r / 0.62), home = smooth((r - 0.62) / 0.3), apart = CARD.height * (0.53 - 0.2 * fall - 0.33 * home), tilt = 0.3 * (1 - fall) * smooth(r / 0.08 + 0.4);
      for (const half of this.halves) { const side = half.userData.side as number; half.visible = on; half.position.set(LAYOUT.deck.x * 0.3 + side * apart, top + 0.0085 + 0.012 * home * (side > 0 ? 1 : 0) + Math.sin(tilt) * CARD.height * 0.42, z); half.rotation.set(0, 0, -side * tilt); }
      ([[left, 1, 0], [right, -1, 1]] as const).forEach(([hold, side, index]) => {
        const base = index === 0 ? this.held : this.rest, at = new Vector3(LAYOUT.deck.x * 0.3 + side * (apart + 0.055), top + 0.062 + 0.012 * (1 - fall), z - 0.105), dir = new Vector3(-side * 0.42, -0.24, 0.88);
        hold.at.lerpVectors(from[index]!, at, down).lerp(base.at, away); hold.along.lerpVectors(along[index]!, dir, down).lerp(base.along, away); hold.palm.lerpVectors(base.palm, new Vector3(-side * 0.35, -0.93, 0), down).lerp(base.palm, away); hold.curl = t > 0.1 && t < 0.88 ? HANDS.cup : index === 0 ? HANDS.deck : HANDS.rest; hold.weight = 1;
      });
    }, () => this.gatherDeck());
    show.at(delay + length * 0.18, () => this.cue(rounds === 2 ? 'shuffle' : 'riffle', 0, z)); this.glance(new Vector3(0, top, z), delay + length);
  }
  private gatherDeck(): void { if (this.pack) this.pack.visible = true; for (const half of this.halves) half.visible = false; }
  /** With nothing left to act out, every hand finds its own way home, however the last gesture ended. */
  private ease(dt: number): void {
    const k = 1 - Math.exp(-5 * dt); this.gatherDeck();
    for (const { body, state } of this.guests.values()) if (body && state === 'seated') for (const hold of [body.left, body.right]) hold.weight = hold.weight < 0.004 ? 0 : hold.weight * (1 - k);
    if (this.dealer) for (const [hold, base, curl] of [[this.dealer.left, this.held, HANDS.deck], [this.dealer.right, this.rest, HANDS.rest]] as const) { hold.at.lerp(base.at, k); hold.along.lerp(base.along, k); hold.palm.lerp(base.palm, k); hold.curl = curl; hold.weight = 1; }
  }

  /* ---- where they look ---- */
  private everyone(at: Vector3, seconds: number): void { this.scene_ = { at, until: this.time + seconds }; }
  private glance(at: Vector3, seconds: number): void { if (this.dealer) { this.dealer.gaze = at; this.dealerGlance = this.time + seconds; } }
  private dealerGlance = 0;
  private face(chair: number, camera: Vector3): Vector3 { const guest = this.guests.get(chair); return guest?.body ? guest.body.headAt() : camera.clone(); }

  update(dt: number, camera: Vector3): void {
    this.time += dt;
    for (let i = this.timers.length - 1; i >= 0; i--) if (this.timers[i]!.at <= this.time) this.timers.splice(i, 1)[0]!.run();
    const view = this.view, acting = view ? [...view.sitters.values()].find((sitter) => sitter.deciding)?.chair : undefined, event = this.scene_ && this.time < this.scene_.until ? this.scene_.at : undefined;
    for (const [chair, guest] of this.guests) {
      const { body } = guest; if (!body) continue;
      if (guest.walk) this.stepWalk(guest, dt);
      else if (guest.state === 'seated') {
        guest.glance -= dt;
        if (event) { body.gaze = event; guest.glance = 0.4 + Math.random() * 0.8; }
        else if (guest.glance < 0) {
          guest.glance = 1.4 + Math.random() * 4; const roll = Math.random(), own = this.spot(chair, cardsOf(chair), 0, 0);
          body.gaze = acting !== undefined && acting !== chair && roll < 0.62 ? this.face(acting, camera) : acting === chair ? (roll < 0.45 ? own : roll < 0.8 ? new Vector3(0, 0.76, 0.1) : this.face(0, camera)) : roll < 0.74 ? new Vector3(0, 0.76, 0) : roll < 0.84 ? camera.clone() : roll < 0.92 ? this.dealer?.headAt() : undefined;
        }
        if (!guest.body.performer.current || (ASIDES as readonly string[]).includes(guest.body.performer.current!)) { if (body.performer.left < 0.7) body.play(this.clips.get(pick(BASE)), { loop: true, fade: 0.7, at: Math.random() * 8 }); }
        else { guest.aside -= dt; if (guest.aside < 0 && this.time > guest.busy && !event) { guest.aside = 12 + Math.random() * 26; body.play(this.clips.get(pick(ASIDES)), { fade: 0.6 }); } }
      }
      body.update(dt);
    }
    if (this.director().show.idle) this.ease(dt);
    const { you } = this; if (you) { const here = Boolean(view && !view.spectator); if (here !== Boolean(you.body.root.parent)) { if (here) this.scene.add(you.body.root); else you.body.root.removeFromParent(); } if (here) { if (this.time > you.busy) this.pose(you, this.peeking); you.body.update(dt); } }
    const { dealer } = this; if (dealer) { if (this.time > this.dealerGlance) { dealer.gaze = acting !== undefined ? this.face(acting, camera) : new Vector3(0, 0.76, 0.05); this.dealerGlance = this.time + 1 + Math.random() * 2.5; } dealer.update(dt); }
  }
  private stepWalk(guest: Guest, dt: number): void {
    const walk = guest.walk!, { body } = guest; const before = walk.at; walk.at += dt * 1.36; let left = walk.at;
    if (Math.floor(before / 0.74) !== Math.floor(walk.at / 0.74)) this.cue('step', body.root.position.x, body.root.position.z, 0.7);
    for (let i = 1; i < walk.path.length; i++) {
      const from = walk.path[i - 1]!, to = walk.path[i]!, length = from.distanceTo(to); if (left > length) { left -= length; continue; }
      const aim = Math.atan2(to.x - from.x, to.z - from.z), now = body.root.rotation.y; body.root.position.lerpVectors(from, to, left / Math.max(length, 1e-4));
      body.root.rotation.y = now + Math.atan2(Math.sin(aim - now), Math.cos(aim - now)) * (walk.at < 0.1 ? 1 : 1 - Math.exp(-6 * dt)); return;
    }
    guest.walk = undefined; walk.then();
  }
  /** Just over a seated player's head, wherever they have leaned to. */
  crown(chair: number, into: Vector3): boolean { const guest = this.guest(chair); if (!guest || guest === this.you) return false; guest.body.headAt(into); into.y += 0.235; return true; }
  get count(): number { return [...this.guests.values()].filter((guest) => guest.body).length; }
  dispose(): void { this.disposed = true; for (const guest of this.guests.values()) guest.body?.root.removeFromParent(); this.guests.clear(); this.you?.body.root.removeFromParent(); this.dealer?.root.removeFromParent(); for (const half of this.halves) half.removeFromParent(); }
}
function setTimeoutIn(timers: { at: number; run(): void }[], at: number, run: () => void): void { timers.push({ at, run }); }
