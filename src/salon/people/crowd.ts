import { riffle } from '../game/riffle';
import { BoxGeometry, ConeGeometry, Group, Mesh, MeshStandardMaterial, Quaternion, Vector3, type Scene } from 'three';
import type { Assets, SalonManifest } from '../engine/assets';
import { castFor } from '../game/casting';
import type { Cast, Director } from '../game/director';
import type { Sound } from '../audio/foley';
import { betAside, betOf, boardScale, cardsOf, LAYOUT, reach, SNAP, snapped, stackOf, STREET } from '../game/seating';
import { BACK, BET, PUSH_LEAD, SHOW } from '../game/beats';
import { GRAB, pushing, throwing, wielding, type FoldStyle } from '../game/folds';
import { arrives, NUDGE, pushed, swept, type Clearing, type Collection, type Delivery, type Point } from '../game/slide';
import { smooth } from '../game/show';
import type { View } from '../game/view';
import { CARD } from '../props/cards';
import { clearanceAt } from '../world/table';
import { grip, HANDS, type Body, type Grip } from './body';
import { openClips, type Clip, type PeopleManifest } from './motion';
import { dress } from './wardrobe';

const BASE = ['neutral', 'neutral2', 'relaxed', 'waiting'] as const, ASIDES = ['look', 'face', 'scratch', 'roll', 'thoughtful', 'shrug'] as const;
/** Where your cards come up to when you look at them: low enough to leave the board in view. */
/** How far apart cards sit when `count` of them are fanned in your hands. */
export const fanned = (count: number): number => Math.min(0.074, 0.2 / Math.max(1, count - 1));
export const HOLD = new Vector3(0.062, 0.89, 0.5);
/** How far behind the rail the hips are, and how much the cushions add to the captured chair. */
const SIT = { back: 0.335, lift: 0.045 };
/** From the wrist to the ends of the fingers, flat and curled: how far behind a thing the hand that touches it belongs. */
const REACH = 0.15, CUPPED = 0.115;
/** Half the width of a hand standing on its edge, and of a handful of chips: how far a hand that pushes them stays behind their middle. */
const BEHIND = 0.05;
const DOWN = new Vector3(0, -1, 0), UP = new Vector3(0, 1, 0);
const pick = <T>(from: readonly T[]): T => from[Math.floor(Math.random() * from.length)]!;
const inward = (seat: { nx: number; nz: number }): Vector3 => new Vector3(-seat.nx, 0, -seat.nz);

interface Guest {
  name: string; face: number; body: Body; state: 'seated' | 'arriving' | 'leaving'; aside: number; glance: number; busy: number;
  /** Where they are along their walk, while they are walking. */
  walk?: { path: Vector3[]; at: number; length: number; then(): void };
}

/** A hand's place, somewhere it can return to. */
type Rest = Pick<Grip, 'at' | 'along' | 'palm' | 'curl' | 'touch'>;
/** One place a hand goes to on its way: what the fingers touch there, which way they point, which way the palm faces, how they are bent. Left out, a direction is whatever comes naturally from that shoulder. */
interface Stop { in: number; tip: Vector3; along?: Vector3; palm?: Vector3; curl: readonly number[]; touch?: number }
/** A gesture's hold on a hand: where the hand was when it took over and how fast it was moving. */
interface Held { mine(): boolean; at: Vector3; along: Vector3; palm: Vector3; touch: number; weight: number; speed: Vector3 }

/** Everyone else in the room: the people in the chairs and the dealer. */
export class Crowd implements Cast {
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
    const at = this.manifest.dealer; dealer.root.position.set(at.x + at.nx * 0.13, 0, at.z + at.nz * 0.13); dealer.root.rotation.y = Math.atan2(-at.nx, -at.nz); dealer.play(this.clips.get('stand'), { loop: true, at: 1 }); dealer.lean = 0.1; dealer.stoop = 1.2; dealer.elastic = 0.22; dealer.attention = 0.8;
    this.dealer = dealer; dealer.floor = this.floor; dealer.care = 1; this.scene.add(dealer.root); this.bowTie(dealer); this.holdDeck(dealer); dealer.update(0.016);
    const arms = await dress(this.assets, people, people.arms, this.size >= 1024 ? 2048 : 1024); if (this.disposed) return;
    // Your shoulders belong just behind your eyes, a little closer in than the others sit.
    this.toChair(0, arms, 0.215); arms.lift = SIT.lift + 0.01; arms.lean = 0.02; arms.stoop = 0.06; arms.twist = 0; arms.elastic = 0.75; arms.play(this.clips.get('neutral'), { loop: true, at: 2 }); for (const mesh of arms.meshes) mesh.castShadow = true;
    arms.floor = this.floor; arms.care = 1; arms.left.weight = arms.right.weight = 1; arms.left.elbow = new Vector3(-0.7, -0.65, 0.2); arms.right.elbow = new Vector3(0.7, -0.65, 0.2); this.you = { name: 'you', face: -1, body: arms, state: 'seated', aside: 1e9, glance: 1e9, busy: 0 }; this.pose(this.you, 0);
  }

  private readonly floor = (x: number, z: number): number => clearanceAt(this.manifest.table, x, z);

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
    const { left, right } = dealer, spot = LAYOUT.deck, { top } = this.manifest.table, settle = (rest: Rest, tip: Vector3, along: Vector3, palm: Vector3, touch: number): void => { rest.along.copy(along).normalize(); rest.palm.copy(palm).normalize(); rest.touch = touch; rest.at.copy(tip).addScaledVector(rest.along, -touch); };
    // The deck lies in the left hand, thumb side up; the fingertips of the right rest on the cloth.
    settle(this.held, new Vector3(spot.x - 0.012, 0.852, spot.z - 0.005), new Vector3(-0.5, -0.1, 0.86), new Vector3(-0.5, 0.86, 0.12), 0.1); settle(this.rest, new Vector3(-0.225, top + 0.014, spot.z + 0.045), new Vector3(0.16, -0.62, 0.77), new Vector3(0.12, -0.78, -0.62), 0.165);
    for (const [hold, rest, out] of [[left, this.held, 1], [right, this.rest, -1]] as const) { hold.at.copy(rest.at); hold.along.copy(rest.along); hold.palm.copy(rest.palm); hold.touch = rest.touch!; hold.curl = rest.curl; hold.weight = 1; hold.elbow = new Vector3(out * 0.55, -0.6, -0.3); }
  }
  private pack: Mesh | undefined;
  private readonly halves: Mesh[] = [];
  private readonly held: Rest = { at: new Vector3(), along: new Vector3(), palm: new Vector3(), curl: HANDS.deck };
  private readonly rest: Rest = { at: new Vector3(), along: new Vector3(), palm: new Vector3(), curl: HANDS.rest };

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
    body.floor = undefined; body.care = 0; if (arrive) this.walkIn(chair, guest); else { body.floor = this.floor; body.care = 1; this.toChair(chair, body); const clip = this.clips.get(pick(BASE))!; body.play(clip, { loop: true, at: Math.random() * clip.length * 0.8, speed: 0.92 + Math.random() * 0.14 }); }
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
      setTimeoutIn(this.timers, this.time + sit.length - 0.1, () => { if (this.guests.get(chair) !== guest) return; guest.state = 'seated'; body.floor = this.floor; this.toChair(chair, body); body.lean = 0.07; body.performer.play(this.clips.get(pick(BASE))!, { loop: true, fade: 0.01 }); });
    });
  }
  private readonly junk = Array.from({ length: 64 }, () => new Quaternion());
  private readonly timers: { at: number; run(): void }[] = [];
  private travel(guest: Guest, path: Vector3[], then: () => void): void { let length = 0; for (let i = 1; i < path.length; i++) length += path[i]!.distanceTo(path[i - 1]!); guest.walk = { path, at: 0, length, then }; }
  join(chair: number): void { const view = this.director().view; if (view && view.viewpoint === this.view?.viewpoint) { this.view = view; const sitter = view.sitters.get(chair); if (sitter && !sitter.you && this.guests.get(chair)?.name !== sitter.name) this.expect(chair, sitter.name, true); } }
  leave(chair: number): void {
    const guest = this.guests.get(chair); if (!guest || guest.state === 'leaving') return; if (!guest.body || guest.state === 'arriving') { this.gone(chair, guest); return; }
    const { body } = guest, rise = this.clips.get('standup'), walk = this.clips.get('walk'); guest.state = 'leaving'; body.floor = undefined; body.gaze = undefined; body.lean = 0; body.left.weight = body.right.weight = 0; if (!rise || !walk) { this.gone(chair, guest); return; }
    const from = this.manifest.seats[chair]!; this.cue('chair', from.x, from.z, 0.7); body.play(rise, { fade: 0.35 }); setTimeoutIn(this.timers, this.time + rise.length - 0.05, () => {
      const hips = new Vector3(); rise.sample(rise.length, this.junk, hips); hips.y = 0; const stand = body.root.localToWorld(hips); body.root.position.copy(stand); body.inPlace = true; body.play(walk, { loop: true, fade: 0.3 }); this.travel(guest, this.route(chair, stand).reverse(), () => this.gone(chair, guest));
    });
  }

  /* ---- what they do ---- */
  /** Your hands at rest on the cloth, and round your cards when you are looking at them. */
  private pose(you: Guest, peek: number): void {
    const { left, right } = this.mine, { top } = this.manifest.table, z = this.manifest.seats[0]!.z, p = smooth(peek), t = this.time, set = (hold: Grip, restAt: Vector3, restAlong: Vector3, restPalm: Vector3, at: Vector3, along: Vector3, palm: Vector3): void => { hold.at.lerpVectors(restAt, at, p); hold.at.y += Math.sin(p * Math.PI) * 0.012; hold.at.x += (hold === left ? -1 : 1) * Math.sin(p ** 1.9 * Math.PI) * 0.12; hold.at.addScaledVector(facing, -Math.sin(p ** 2.4 * Math.PI) * 0.055); hold.along.lerpVectors(restAlong, along, p).normalize(); hold.palm.lerpVectors(restPalm, palm, p).normalize(); hold.weight = 1; };
    const breathe = Math.sin(t * 1.3) * 0.0012;
    // The hands part, the cards come up between them, and they close.
    // Fingers behind the cards, thumbs in front, wrists low and to the sides: all measured from the cards, which tilt to face your eyes.
    const wide = this.fan;
    const facing = this.facing.subVectors(this.eye, HOLD).setX(0).normalize(), up = this.above.set(0, facing.z, -facing.y), frame = (x: number, u: number, f: number): Vector3 => new Vector3(x, 0, 0).addScaledVector(up, u).addScaledVector(facing, f);
    for (let [hold, side, restAt] of [[left, -1, new Vector3(-0.115 - this.aside * 0.075, top + 0.052 + breathe, z - 0.30 + this.aside * 0.105)], [right, 1, new Vector3(0.265, top + 0.052 - breathe, z - 0.31 + this.aside * 0.06)]] as const) {
      set(hold, restAt, new Vector3(-side * 0.32, -0.17, -0.93), new Vector3(-side * 0.15, -0.98, 0), frame(side * (0.157 + wide), -0.05, -0.082).add(HOLD), frame(-side * 0.84, 0.5, -0.28), frame(-side * 0.1, 0, 1));
      hold.curl = p > 0.5 ? HANDS.cards : HANDS.rest; if (this.time > you.busy) { const own = side < 0 ? you.body.left : you.body.right; own.at.copy(hold.at); own.along.copy(hold.along); own.palm.copy(hold.palm); own.curl = hold.curl; own.touch = 0; own.weight = 1; hold = own; } else hold = side < 0 ? you.body.left : you.body.right; (hold.thumb ??= new Vector3()).copy(frame(side * (0.052 + wide), -0.012, 0.014)).add(HOLD); hold.press = Math.max(0, p * 1.6 - 0.6);
    }
  }
  /** Where your hands belong at this moment, whether or not they are busy with something else. */
  private readonly mine = { left: grip(), right: grip() };
  /** 0–1: how far your hands have been drawn back, so that they do not lie on cards you have shown. */
  private aside = 0;
  /** 0–1: how far you have your cards lifted. */
  peek(amount: number, eye: Vector3, count = 2): void { this.peeking = amount; this.eye.copy(eye); if (count) this.fan = (fanned(count) * (count - 1) - fanned(2)) / 2; }
  /** How much further apart your hands are than round two cards. */
  private fan = 0;
  private readonly eye = new Vector3(0, 1.29, 1.2);
  private readonly facing = new Vector3();
  private readonly above = new Vector3();

  private guest(chair: number): Guest | undefined {
    if (chair === 0 && this.you && this.view && !this.view.spectator) return this.you; const guest = this.guests.get(chair); return guest?.body && guest.state === 'seated' ? guest : undefined; }
  /**
   * Take a hand over from whatever it is doing. The latest gesture has it, and the one before
   * lets go at once, so two of them can never pull it back and forth between them.
   */
  private take(hold: Grip): Held {
    hold.soon = undefined;
    const turn = (this.turns.get(hold) ?? 0) + 1; this.turns.set(hold, turn); const moving = this.moving.get(hold)?.speed, speed = hold.weight > 0.5 && moving ? moving.clone().clampLength(0, 2.2) : new Vector3();
    return { mine: () => this.turns.get(hold) === turn, at: hold.at.clone(), along: hold.along.clone(), palm: hold.palm.clone(), touch: hold.touch ?? 0, weight: hold.weight, speed };
  }
  private readonly turns = new Map<Grip, number>();
  /** How fast each hand is going, so whoever takes it over carries on from there instead of stopping it dead. */
  private readonly moving = new Map<Grip, { was: Vector3; speed: Vector3 }>();
  private track(): void {
    const { now } = this.director().show, dt = now - this.clock; this.clock = now; if (dt <= 0) return;
    const follow = (hold: Grip): void => { let seen = this.moving.get(hold); if (!seen) this.moving.set(hold, seen = { was: hold.at.clone(), speed: new Vector3() }); seen.speed.subVectors(hold.at, seen.was).divideScalar(dt); seen.was.copy(hold.at); };
    if (this.dealer) { follow(this.dealer.left); follow(this.dealer.right); } for (const { body } of this.guests.values()) if (body) { follow(body.left); follow(body.right); } if (this.you) { follow(this.you.body.left); follow(this.you.body.right); }
  }
  private clock = 0;
  /** The last of the speed a hand had when it was taken over, running out over a fifth of a second. */
  private coast(hold: Grip, held: Held, seconds: number): void { const left = 1 - seconds / 0.2; if (left > 0) hold.at.addScaledVector(held.speed, seconds * left * left); }
  /** Where a hand goes when it has nothing to do. Players' hands go back to their own performance instead. */
  private homeOf(body: Body, side: 'left' | 'right'): Rest | undefined { return body === this.dealer ? (side === 'left' ? this.held : this.rest) : body === this.you?.body ? this.mine[side] : undefined; }
  private goHome(hold: Grip, home: Rest | undefined, from: { at: Vector3; along: Vector3; palm: Vector3; touch: number }, t: number): void {
    hold.soon = undefined; const p = smooth(t); if (!home) { hold.weight = 1 - p; if (p > 0.4) hold.curl = HANDS.rest; return; }
    hold.at.lerpVectors(from.at, home.at, p); /* Up and over, not dragged across the cloth. */ hold.at.y += Math.sin(p * Math.PI) * Math.min(0.05, from.at.distanceTo(home.at) * 0.12); hold.along.lerpVectors(from.along, home.along, p).normalize(); hold.palm.lerpVectors(from.palm, home.palm, p).normalize(); hold.touch = from.touch + ((home.touch ?? 0) - from.touch) * p; if (p > 0.25) hold.curl = home.curl; hold.weight = 1;
  }

  /** Where a shoulder is once its owner leans in to reach for something. */
  private shoulder(body: Body, side: 'left' | 'right'): Vector3 { const { position, rotation } = body.root, out = side === 'left' ? 0.19 : -0.19, ahead = body === this.dealer ? 0.2 : body === this.you?.body ? 0 : 0.16, c = Math.cos(rotation.y), n = Math.sin(rotation.y); return new Vector3(position.x + c * out + n * ahead, 0, position.z - n * out + c * ahead); }
  /** The way fingers point when that arm simply reaches out to there. */
  private natural(body: Body, side: 'left' | 'right', tip: Vector3, dip = 0.24): Vector3 { const from = this.shoulder(body, side), forward = new Vector3(Math.sin(body.root.rotation.y), 0, Math.cos(body.root.rotation.y)), line = new Vector3(tip.x - from.x, 0, tip.z - from.z); return line.normalize().addScaledVector(forward, 0.35).normalize().setY(-dip).normalize(); }

  /** Run a hand through a list of places on the show's clock. */
  private hand(body: Body, side: 'left' | 'right', delay: number, stops: Stop[], release = 0.55): void {
    const way = stops.map((stop) => ({ ...stop, along: (stop.along ?? this.natural(body, side, stop.tip)).clone().normalize(), palm: stop.palm ?? DOWN, touch: stop.touch ?? REACH })), ends: number[] = []; let sum = 0; for (const { in: length } of way) ends.push(sum += length);
    this.guide(body, side, delay, sum, (seconds, into, held) => {
      let index = 0; while (index < way.length - 1 && seconds >= ends[index]!) index++; const stop = way[index]!, before = index ? way[index - 1]! : held ?? stop, p = smooth(1 - (ends[index]! - seconds) / stop.in);
      into.tip.lerpVectors(before.tip, stop.tip, p); into.along.lerpVectors(before.along, stop.along, p); into.palm.lerpVectors(before.palm, stop.palm, p); into.touch = before.touch + (stop.touch - before.touch) * p; into.curl = stop.curl; into.in = index ? 1 : p;
    }, release);
  }
  /**
   * Let `where` say, at every moment, what a hand touches and how; this looks after getting
   * hold of the hand, leaning the body in ahead of it, and seeing it home. `held` is where the
   * hand was, for as long as it has not been told to be anywhere.
   */
  private guide(body: Body, side: 'left' | 'right', delay: number, length: number, where: (seconds: number, into: Touch, held: Touch | undefined) => void, release = 0.55): void {
    const hold: Grip = body[side], now = touching(), next = touching(), last = { at: new Vector3(), along: new Vector3(), palm: new Vector3(), touch: 0 }; let held: Held | undefined, from: Touch | undefined;
    this.director().show.add(delay, length + release, (t) => {
      if (!held) { held = this.take(hold); if (held.weight >= 0.02) from = { tip: held.at.clone().addScaledVector(held.along, held.touch), along: held.along, palm: held.palm, touch: held.touch, curl: hold.curl, in: 0 }; }
      if (!held.mine()) return; const seconds = t * (length + release); if (seconds >= length) { if (!last.touch) this.settleOn(where, length, now, from, last); this.goHome(hold, this.homeOf(body, side), last, (seconds - length) / release); return; }
      where(seconds, now, from); where(Math.min(length, seconds + 0.17), next, from); (hold.soon ??= new Vector3()).copy(next.tip).addScaledVector(next.along.normalize(), -next.touch);
      hold.along.copy(now.along).normalize(); hold.palm.copy(now.palm).normalize(); hold.touch = now.touch; hold.at.copy(now.tip).addScaledVector(hold.along, -now.touch); this.coast(hold, held, seconds); hold.curl = now.curl; hold.weight = held.weight + (1 - held.weight) * now.in;
      last.at.copy(hold.at); last.along.copy(hold.along); last.palm.copy(hold.palm); last.touch = now.touch;
    });
  }
  /** However few frames a gesture was given, the hand goes home from where it ended. */
  private settleOn(where: (seconds: number, into: Touch, held: Touch | undefined) => void, length: number, now: Touch, from: Touch | undefined, last: { at: Vector3; along: Vector3; palm: Vector3; touch: number }): void { where(length, now, from); last.along.copy(now.along).normalize(); last.palm.copy(now.palm).normalize(); last.touch = now.touch; last.at.copy(now.tip).addScaledVector(last.along, -now.touch); }
  /** Get from wherever the hand was to `now` in `length` seconds, over things and not through them. */
  private arrive(now: Touch, held: Touch | undefined, seconds: number, length: number, over = 0.03): void { const p = smooth(seconds / length); now.in = p; if (!held || p >= 1) return; now.tip.lerpVectors(held.tip, now.tip, p).y += Math.sin(p * Math.PI) * over; now.along.normalize().lerpVectors(held.along, now.along, p); now.palm.normalize().lerpVectors(held.palm, now.palm, p); now.touch = held.touch + (now.touch - held.touch) * p; }
  private spot(chair: number, deep: number, right: number, y: number): Vector3 { const at = reach(this.manifest.seats[chair]!, deep, right); return new Vector3(at.x, this.manifest.table.top + y, at.z); }

  bet(chair: number, delay: number, big: boolean): void {
    const guest = this.guest(chair); if (!guest) return; const { inward: deep, right: aside } = stackOf(chair);
    guest.busy = this.time + delay + 1.9;
    const shoveOut = (side: 'left' | 'right', from: number, to: number): void => { const put = this.spot(chair, betOf(chair) - BEHIND, to, 0.03); this.hand(guest.body, side, delay, [{ in: 0.34, tip: this.spot(chair, deep - BEHIND, from, 0.034), curl: HANDS.push }, { in: BET, tip: put, curl: HANDS.push }, { in: 0.18, tip: this.spot(chair, betOf(chair) - BEHIND - 0.03, to, 0.07), curl: HANDS.flat }]); };
    // Your chips are at your left hand.
    shoveOut(chair === 0 ? 'left' : 'right', aside, betAside(chair)); if (big && chair !== 0) shoveOut('left', LAYOUT.stackRight - 0.16, -0.11);
  }
  /** Reach over your own bet, put a hand down behind what nobody called, and draw it in. */
  back(chair: number, delay: number): void {
    const guest = this.guest(chair); if (!guest) return; const { inward: deep, right: aside } = stackOf(chair), home = inward(this.manifest.seats[chair]!).negate().setY(-0.6).normalize(); guest.busy = this.time + delay + BACK.reach + BACK.draw + 0.9;
    this.hand(guest.body, chair === 0 ? 'left' : 'right', delay, [{ in: BACK.reach * 0.72, tip: this.spot(chair, betOf(chair) + 0.045, betAside(chair), 0.06), curl: HANDS.cup, palm: home, touch: CUPPED }, { in: BACK.reach * 0.28, tip: this.spot(chair, betOf(chair) + 0.045, betAside(chair), 0.022), curl: HANDS.cup, palm: home, touch: CUPPED }, { in: BACK.draw, tip: this.spot(chair, deep + 0.045, aside, 0.024), curl: HANDS.cup, palm: home, touch: CUPPED }]);
  }
  /** Two taps of the fingertips on the open cloth between your cards and your chips. */
  check(chair: number, delay: number): void {
    const guest = this.guest(chair); if (!guest) return; const at = (y: number): Vector3 => this.spot(chair, chair === 0 ? 0.43 : 0.4, 0.13, y), up = at(0.055), down = at(0.012), along = this.natural(guest.body, 'right', down, 0.5), tap = (length: number, tip: Vector3): Stop => ({ in: length, tip, along, curl: HANDS.tap });
    guest.busy = this.time + delay + 1.6; this.hand(guest.body, 'right', delay, [tap(0.34, up), tap(0.085, down), tap(0.12, up), tap(0.085, down), tap(0.16, up)]);
  }
  /** Hand and cards follow the same motion (folds.ts), so they stay together until the fingers open. */
  fold(chair: number, delay: number, style: FoldStyle, from: Point, to: Point): void {
    const guest = this.guest(chair); if (!guest) return; const { body } = guest, path = new Vector3(to.x - from.x, 0, to.z - from.z), distance = path.length(), { top } = this.manifest.table; path.normalize();
    const straight = this.natural(body, 'right', new Vector3(from.x, top, from.z), 0.2), rest = new Vector3();
    if (style === 'push') {
      const slide = pushing(distance), length = GRAB + slide.push + 0.4; guest.busy = this.time + delay + length + 0.8;
      this.guide(body, 'right', delay, length, (seconds, now, held) => { const gone = pushed(slide, seconds - GRAB), off = smooth((gone - slide.stroke) / 0.05); now.tip.set(from.x, top + 0.013 + off * 0.02, from.z).addScaledVector(path, gone); now.along.copy(straight); now.palm.copy(DOWN); now.touch = REACH - 0.03; now.curl = HANDS.flat; this.arrive(now, held, seconds, GRAB * 0.85); });
      return;
    }
    // Fingers over the cards and the thumb under them; the wrist cocks one way and snaps through the other, which is what sets them spinning.
    const plan = throwing(distance), length = GRAB + plan.leave + 0.36, turn = style === 'spin' ? 0.42 : -0.42; guest.busy = this.time + delay + length + 0.8;
    this.guide(body, 'right', delay, length, (seconds, now, held) => {
      const t = seconds - GRAB, { along, high, wrist } = wielding(plan, t), loose = smooth((t - plan.leave) / 0.12); now.tip.set(from.x, top + 0.014 + high, from.z).addScaledVector(path, along); now.along.copy(straight).setY(-0.2 + high * 1.6 - (wrist > 0 ? wrist * 0.12 : 0)).applyAxisAngle(UP, turn * wrist);
      now.palm.copy(DOWN).addScaledVector(rest.crossVectors(UP, straight), 0.3 * Math.max(0, wrist)); now.touch = REACH - 0.035; now.curl = t < -0.06 ? HANDS.flat : loose > 0.3 ? HANDS.flat : HANDS.flick; this.arrive(now, held, seconds, GRAB * 0.85);
    });
  }
  /** Turn your own cards over: fingers under the near edge, up, and over away from you. */
  show(chair: number, delay: number, from: Point, to: Point): void {
    const guest = this.guest(chair); if (!guest) return; const { body } = guest, { top } = this.manifest.table, ahead = inward(this.manifest.seats[chair]!), left = new Vector3().crossVectors(UP, ahead); guest.busy = this.time + delay + SHOW.grab + SHOW.turn + 1.2;
    const start = new Vector3(from.x, top, from.z), end = new Vector3(to.x, top, to.z), straight = this.natural(body, 'right', start, 0.12);
    this.guide(body, 'right', delay, SHOW.grab + SHOW.turn + 0.14, (seconds, now, held) => {
      const p = Math.min(1, Math.max(0, (seconds - SHOW.grab) / SHOW.turn)), over = smooth(p) * 1.9, off = smooth((seconds - SHOW.grab - SHOW.turn * 0.86) / 0.2); now.tip.lerpVectors(start, end, smooth(p)).addScaledVector(ahead, -0.045 - off * 0.05); now.tip.y = top + 0.014 + Math.sin(Math.PI * p) * 0.052 + off * 0.02;
      now.along.copy(straight); now.palm.copy(DOWN).multiplyScalar(Math.cos(over)).addScaledVector(left, Math.sin(over)); now.touch = REACH - 0.02; now.curl = off > 0.5 ? HANDS.flat : HANDS.pinch; this.arrive(now, held, seconds, SHOW.grab * 0.9);
    });
  }
  /** Reach out for chips that are on their way and rake them in. `meets` is when they come to rest within reach. */
  win(chair: number, delay: number, plan: Delivery): void {
    const guest = this.guest(chair); if (!guest) return; const { body } = guest, { draw, drawing } = plan, { top } = this.manifest.table, meets = arrives(plan), lead = Math.min(0.5, meets), begin = delay + meets - lead; guest.busy = this.time + begin + lead + drawing + 0.9;
    // Your chips come to your left, past your cards: one hand meets them there. Everyone else uses both.
    for (const [side, aside] of chair === 0 ? [['left', 0]] as const : [['right', 1], ['left', -1]] as const) this.guide(body, side, begin, lead + drawing, (seconds, now, held) => {
      const gone = draw.length * smooth((seconds - lead) / drawing), at = draw.at(gone), way = draw.heading(gone), across = this.across.set(-way.z, 0, way.x), out = aside * 0.062 * (body === this.you?.body ? 0 : 1); // Beyond them, palm towards yourself, fingers curled round.
      now.tip.set(at.x - way.x * 0.055 + across.x * -out, top + 0.024, at.z - way.z * 0.055 + across.z * -out); now.along.copy(this.natural(body, side, now.tip, 0.3)); now.palm.set(way.x * 0.75, -0.65, way.z * 0.75); now.touch = CUPPED; now.curl = HANDS.cup; this.arrive(now, held, seconds, lead * 0.95, 0.05);
    });
  }
  private readonly across = new Vector3();
  /**
   * Deal to these chairs, one card every `gap` seconds from `begin`. One movement from the first
   * card to the last: the hand swings round the table with the cards and flicks each one out,
   * no harder than a wrist could at that pace, instead of starting and stopping for every card.
   */
  deal(chairs: number[], begin: number, gap: number): void {
    const { dealer } = this; if (!dealer || !chairs.length) return; const deck = this.deckTop(), lead = Math.min(0.38, begin), dealing = chairs.length * gap, flick = Math.min(0.1, 4.2 * gap * gap), ways = chairs.map((chair) => { const to = this.manifest.seats[chair]!; return new Vector3(to.x - deck.x, 0, to.z - deck.z).normalize(); }), way = new Vector3(), take = this.natural(dealer, 'right', deck, 0.3);
    this.guide(dealer, 'right', begin - lead, lead + dealing, (seconds, now, held) => {
      const t = seconds - lead; way.set(0, 0, 0); let sum = 0; for (let i = 0; i < ways.length; i++) { const far = (t / gap - i - 0.5) / 1.5; if (Math.abs(far) > 3) continue; const k = Math.exp(-far * far * 0.5); way.addScaledVector(ways[i]!, k); sum += k; } if (sum > 1e-6) way.divideScalar(sum); else way.copy(ways[0]!);
      // Out and back for every card, the fingers opening as it leaves; the wrist only leans the way the cards go.
      const out = t < 0 ? 0 : Math.sin((Math.PI * t) / gap) ** 2; now.tip.copy(deck).addScaledVector(way, 0.02 + flick * out); now.tip.y -= 0.012 * out; now.along.copy(take).addScaledVector(way, 0.45).setY(-0.26); now.palm.set(0.22, -1, 0); now.touch = REACH - 0.02; now.curl = out > 0.45 ? HANDS.flat : HANDS.pinch; this.arrive(now, held, seconds, lead);
    }, 0.65);
    [...new Set(chairs)].forEach((chair) => { const to = this.manifest.seats[chair]!; this.director().show.at(begin + chairs.indexOf(chair) * gap, () => this.glance(this.director().surfacePoint(to.x * 0.6, to.z * 0.6), 0.5)); });
  }
  /** The near end of the deck in the dealer's hand, where the top card is taken. */
  private deckTop(): Vector3 { return new Vector3(LAYOUT.deck.x - 0.035, 0.872, LAYOUT.deck.z + 0.005); }
  /** Bring the flop off the deck to `spots`, the first carrying them all, turn it over there and draw the rest across. */
  street(spots: Point[], delay: number): void {
    const { dealer } = this; if (!dealer) return; const first = spots[0]!, final = spots.at(-1)!, { top } = this.manifest.table, near = (x: number, z: number, y = 0.016): Vector3 => new Vector3(x, top + y, z - 0.05), lead = Math.min(0.34, delay);
    this.hand(dealer, 'right', delay - lead, [{ in: lead, tip: this.deckTop(), curl: HANDS.pinch }, { in: STREET.bring, tip: near(first.x, first.z), curl: HANDS.pinch }, { in: 0.23, tip: near(first.x + 0.03, first.z, 0.05), curl: HANDS.hold }, { in: STREET.spread - STREET.bring - 0.23, tip: near(first.x + 0.02, first.z), curl: HANDS.flat }, ...(spots.length > 1 ? [{ in: STREET.across, tip: near(final.x - 0.03, final.z), curl: HANDS.flat }] : [])]);
    this.everyone(new Vector3(first.x, top, first.z), 2.2);
  }
  /** One card: burn the one above it, take it, and lay it face up in its place, all without stopping. `delay` is when the hand should have the first of them. */
  snap(spot: Point, delay: number, burn: Point | undefined, two: boolean): void {
    const { dealer } = this; if (!dealer) return; const { top } = this.manifest.table, deck = this.deckTop(), lead = Math.min(SNAP.take, delay), aside = burn ? SNAP.burn + SNAP.back : 0, natural = this.natural(dealer, 'right', new Vector3(spot.x, top, spot.z), 0.2), take = this.natural(dealer, 'right', deck, 0.24), put = burn && new Vector3(burn.x - 0.02, top + 0.016, burn.z - 0.02), half = (CARD.height * boardScale(two)) / 2, from = LAYOUT.deck;
    this.guide(dealer, 'right', delay - lead, lead + aside + SNAP.bring + 0.1, (seconds, now, held) => {
      const t = seconds - lead; now.touch = REACH - 0.02; now.curl = HANDS.pinch;
      if (put && t < aside) { const p = t < SNAP.burn ? smooth(t / SNAP.burn) : 1 - smooth((t - SNAP.burn) / SNAP.back); now.tip.lerpVectors(deck, put, p).y += Math.sin(p * Math.PI) * 0.012; now.along.copy(take); now.palm.set(0.45, -0.9, 0); this.arrive(now, held, seconds, lead); return; }
      // The hand has the end nearest the dealer, palm up under it, and turns palm down as the card comes over.
      const x = Math.max(0, (t - aside) / SNAP.bring), { along, high, turned } = snapped(x), over = (1 - turned) * 1.9 * smooth(x / 0.2) + (1 - smooth(x / 0.2)) * 0.46, off = smooth((x - 0.96) / 0.2);
      now.tip.set(from.x + (spot.x - from.x) * along, 0, from.z + (spot.z - from.z) * along - (0.02 + (half - 0.02) * along) - off * 0.03).setY((deck.y - top) * (1 - along) + high + top + 0.016 + off * 0.02); if (x < 0.12) now.tip.lerpVectors(deck, now.tip, smooth(x / 0.12));
      now.along.lerpVectors(take, natural, along); now.palm.set(Math.sin(over), -Math.cos(over), 0); if (off > 0.4) now.curl = HANDS.flat; if (!put) this.arrive(now, held, seconds, lead);
    }, 0.6);
    this.everyone(new Vector3(spot.x, top, spot.z), 2.2);
  }
  /** Bring the bets in: whoever is out of the dealer's reach shoves theirs forward, and both of the dealer's hands sweep them to the middle. */
  collect(plan: Collection, delay: number): void {
    const { dealer } = this, { top } = this.manifest.table; if (!dealer) return;
    for (const { chair, track, slide } of plan.nudges.values()) {
      const guest = this.guest(chair); if (!guest) continue; const side = chair === 0 ? 'left' : 'right', length = NUDGE.reach + slide.push + 0.18; guest.busy = this.time + delay + length + 0.8;
      this.guide(guest.body, side, delay, length, (seconds, now, held) => { const gone = Math.min(track.length, pushed(slide, seconds - NUDGE.reach, 0.02)), at = track.at(gone), way = track.heading(gone); now.tip.set(at.x - way.x * BEHIND, top + 0.026, at.z - way.z * BEHIND); now.along.copy(this.natural(guest.body, side, now.tip)); now.palm.copy(DOWN); now.touch = REACH - 0.02; now.curl = HANDS.push; this.arrive(now, held, seconds, NUDGE.reach * 0.95); });
    }
    for (const stroke of plan.strokes) this.sweep(stroke.side, delay, plan.begin, plan.begin + plan.length, (seconds) => { const gone = swept(plan, stroke, seconds); return { at: stroke.track.at(gone), way: stroke.track.heading(Math.min(stroke.track.length - 0.04, gone)) }; });
    this.glance(new Vector3(0, top, 0), delay + 1.2);
  }
  /** Both hands draw the community cards back to the deck. */
  clear(plan: Clearing, delay: number): void { for (const { side, track } of plan.strokes) this.sweep(side, delay, plan.begin, plan.begin + plan.length, (seconds) => { const gone = track.length * smooth((seconds - plan.begin) / plan.length); return { at: track.at(gone), way: track.heading(gone) }; }, true); }
  /** One of the dealer's hands behind something, on its edge like a rake, moving the way that goes. The left keeps hold of the deck. */
  private sweep(side: 'left' | 'right', delay: number, begin: number, length: number, where: (seconds: number) => { at: Point; way: Point }, flat = false): void {
    const { dealer } = this; if (!dealer) return; const { top } = this.manifest.table, inwards = side === 'right' ? 1 : -1;
    this.guide(dealer, side, delay, length, (seconds, now, held) => {
      const { at, way } = where(seconds); now.tip.set(at.x - way.x * BEHIND, top + (flat ? 0.022 : 0.034), at.z - way.z * BEHIND); now.along.copy(this.natural(dealer, side, now.tip, 0.2)); now.palm.set(inwards * 0.8, flat ? -0.9 : -0.35, Math.min(0, way.z) * 0.5); now.touch = REACH - 0.03; now.curl = side === 'left' ? HANDS.deck : flat ? HANDS.flat : HANDS.cup; this.arrive(now, held, seconds, begin * 0.95, 0.05);
    }, 0.6);
  }
  /** Break the pot down: the dealer's free hand goes back to the middle for each pile and draws it out to its place. */
  cut(spots: Point[], delay: number, begin: number, beat: number): void {
    const { dealer } = this; if (!dealer) return; const top = this.manifest.table.top + 0.03, behind = LAYOUT.pot.z - 0.03, middle = new Vector3(LAYOUT.pot.x, top, behind);
    this.hand(dealer, 'right', delay, [{ in: begin, tip: middle, curl: HANDS.cup, touch: CUPPED }, ...spots.flatMap(({ x }, index): Stop[] => [{ in: beat * 0.35, tip: index ? middle.clone().lerp(new Vector3(spots[index - 1]!.x, top, behind), 0.25).setY(top + 0.02) : middle, curl: HANDS.cup, touch: CUPPED }, { in: beat * 0.65, tip: new Vector3(x, top, behind), curl: HANDS.push }])]);
    this.everyone(new Vector3(LAYOUT.pot.x, this.manifest.table.top, LAYOUT.pot.z), begin + beat * spots.length + 0.4);
  }
  /** Shove a pile out to its winner: the hand is behind it until the stroke ends and the chips slide on. */
  push(chair: number, delay: number, plan: Delivery): void {
    const { dealer } = this; if (!dealer) return; const seat = this.manifest.seats[chair]!, { top } = this.manifest.table, { out, slide } = plan, side = 'right', lead = PUSH_LEAD;
    this.guide(dealer, side, delay - lead, lead + slide.push + 0.22, (seconds, now, held) => {
      const gone = pushed(slide, seconds - lead, 0.03), at = out.at(gone), way = out.heading(gone); now.tip.set(at.x - way.x * 0.065, top + 0.03, at.z - way.z * 0.065); now.along.copy(this.natural(dealer, side, now.tip)).addScaledVector(UP, 0.02); now.palm.set(way.x * 0.35, -1, way.z * 0.35); now.touch = REACH - 0.04; now.curl = HANDS.push; this.arrive(now, held, seconds, lead * 0.95, 0.05);
    });
    this.everyone(new Vector3(seat.x, 1.2, seat.z), 1.6);
  }

  allIn(chair: number, delay: number): void { this.director().show.at(delay, () => this.everyone(this.spot(chair, 0.2, 0, 0.45), 2.6)); }
  /** Cut, riffle, square, and back into the hand. The whole thing fits the time it is given. */
  shuffle(delay: number, length: number): void {
    const { dealer, pack } = this; if (!dealer || !pack) return; const { left, right } = dealer, top = this.manifest.table.top, z = LAYOUT.deck.z + 0.05, rounds = length > 1.4 ? 2 : 1, show = this.director().show; let start: Held[] | undefined;
    show.add(delay, length, (t) => {
      const from = start ??= [this.take(left), this.take(right)]; const down = smooth(t / 0.18), away = smooth((t - 0.86) / 0.14), on = t > 0.13 && t < 0.9; pack.visible = !on;
      // Within the middle stretch: ends lifted, let fall into each other, pushed home.
      const run = Math.min(0.9999, Math.max(0, (t - 0.18) / 0.66)) * rounds, { tilt, fall, home, ...pair } = riffle(run), apart = CARD.height * pair.apart;
      for (const half of this.halves) { const side = half.userData.side as number; half.visible = on; half.position.set(LAYOUT.deck.x * 0.3 + side * apart, top + 0.0085 + 0.012 * home * (side > 0 ? 1 : 0) + Math.sin(tilt) * CARD.height * 0.42, z); half.rotation.set(0, 0, -side * tilt); }
      ([[left, 1, 0], [right, -1, 1]] as const).forEach(([hold, side, index]) => {
        const base = index === 0 ? this.held : this.rest, at = new Vector3(LAYOUT.deck.x * 0.3 + side * (apart + 0.055), top + 0.062 + 0.012 * (1 - fall), z - 0.105), dir = new Vector3(-side * 0.42, -0.24, 0.88);
        const was = from[index]!; if (!was.mine()) return; hold.at.lerpVectors(was.at, at, down).lerp(base.at, away); this.coast(hold, was, t * length); hold.along.lerpVectors(was.along, dir, down).lerp(base.along, away); hold.palm.lerpVectors(was.palm, new Vector3(-side * 0.35, -0.93, 0), down).lerp(base.palm, away); hold.touch = (was.touch + (0.1 - was.touch) * down) * (1 - away) + (base.touch ?? 0) * away; hold.curl = t > 0.1 && t < 0.88 ? HANDS.cup : index === 0 ? HANDS.deck : HANDS.rest; hold.weight = 1;
      });
    }, () => this.gatherDeck());
    show.at(delay + length * 0.18, () => this.cue(rounds === 2 ? 'shuffle' : 'riffle', 0, z)); this.glance(new Vector3(0, top, z), delay + length);
  }
  private gatherDeck(): void { if (this.pack) this.pack.visible = true; for (const half of this.halves) half.visible = false; }
  /** With nothing left to act out, every hand finds its own way home, however the last gesture ended. */
  private ease(dt: number): void {
    const k = 1 - Math.exp(-5 * dt); this.gatherDeck();
    for (const { body, state } of this.guests.values()) if (body && state === 'seated') for (const hold of [body.left, body.right]) hold.weight = hold.weight < 0.004 ? 0 : hold.weight * (1 - k);
    if (this.dealer) for (const [hold, base, curl] of [[this.dealer.left, this.held, HANDS.deck], [this.dealer.right, this.rest, HANDS.rest]] as const) { hold.at.lerp(base.at, k); hold.along.lerp(base.along, k); hold.palm.lerp(base.palm, k); hold.touch = (hold.touch ?? 0) + ((base.touch ?? 0) - (hold.touch ?? 0)) * k; hold.curl = curl; hold.weight = 1; }
  }

  /** Where every hand is right now, wrist first and then the fingertips, for tests: hands belong above the table. */
  hands(): { who: number; side: 'L' | 'R'; busy: boolean; goal?: number[]; shoulder: number[]; joints: number[][] }[] {
    const found: { who: number; side: 'L' | 'R'; busy: boolean; goal?: number[]; shoulder: number[]; joints: number[][] }[] = [], at = new Vector3();
    const add = (who: number, body: Body): void => { for (const side of ['L', 'R'] as const) found.push({ who, side, busy: (side === 'L' ? body.left : body.right).weight > 0.02, ...((side === 'L' ? body.left : body.right).weight > 0.98 ? { goal: (side === 'L' ? body.left : body.right).at.toArray() } : {}), shoulder: body.bones.get(`${side}_UpperArm`)?.getWorldPosition(at).toArray() ?? [], joints: ['Forearm', 'Hand', 'Finger02', 'Finger12', 'Finger22', 'Finger32', 'Finger42'].flatMap((name) => { const bone = body.bones.get(`${side}_${name}`); if (!bone) return []; bone.getWorldPosition(at); return [[at.x, at.y, at.z]]; }) }); };
    if (this.dealer) add(-1, this.dealer); for (const [chair, { body, state }] of this.guests) if (body && state === 'seated') add(chair, body); if (this.you?.body.root.parent) add(0, this.you.body); return found;
  }

  /* ---- where they look ---- */
  private everyone(at: Vector3, seconds: number): void { this.scene_ = { at, until: this.time + seconds }; }
  private glance(at: Vector3, seconds: number): void { if (this.dealer) { this.dealer.gaze = at; this.dealerGlance = this.time + seconds; } }
  private dealerGlance = 0;
  private face(chair: number, camera: Vector3): Vector3 { const guest = this.guests.get(chair); return guest?.body ? guest.body.headAt() : camera.clone(); }

  update(dt: number, camera: Vector3): void {
    this.time += dt; this.track();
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
    const { you } = this; if (you) { const here = Boolean(view && !view.spectator); if (here !== Boolean(you.body.root.parent)) { if (here) this.scene.add(you.body.root); else you.body.root.removeFromParent(); } if (here) { this.aside += ((this.director().open(0) ? 1 : 0) - this.aside) * (1 - Math.exp(-6 * dt)); this.pose(you, this.peeking); you.body.update(dt); } }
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
  get count(): number { return [...this.guests.values()].filter((guest) => guest.body).length; }
  dispose(): void { this.disposed = true; for (const guest of this.guests.values()) guest.body?.root.removeFromParent(); this.guests.clear(); this.you?.body.root.removeFromParent(); this.dealer?.root.removeFromParent(); for (const half of this.halves) half.removeFromParent(); }
}
/** What a hand touches and how, for one moment. `in` is how much of the arm belongs to the gesture yet. */
interface Touch { tip: Vector3; along: Vector3; palm: Vector3; touch: number; curl: readonly number[]; in: number }
const touching = (): Touch => ({ tip: new Vector3(), along: new Vector3(), palm: new Vector3(), touch: 0, curl: HANDS.rest, in: 0 });
function setTimeoutIn(timers: { at: number; run(): void }[], at: number, run: () => void): void { timers.push({ at, run }); }
