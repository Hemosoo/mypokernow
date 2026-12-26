import { Matrix4, NoToneMapping, PCFShadowMap, PerspectiveCamera, Quaternion, Raycaster, SRGBColorSpace, Vector2, Vector3, WebGLRenderer } from 'three';
import type { TableState } from '../adapter/pokernow/table-state';
import type { Settings, Theme } from '../types';
import { Assets } from './engine/assets';
import { Governor, guessTier, TIERS, type Tier } from './engine/governor';
import { Head } from './engine/head';
import { Look } from './engine/look';
import { Post } from './engine/post';
import { Director, type Cast } from './game/director';
import { ease } from './engine/head';
import { Speaker } from './audio/speaker';
import type { Sound } from './audio/foley';
import { Hint } from './hud/hint';
import { Menu } from './hud/menu';
import { Plates } from './hud/plates';
import { plateSpot, pointing } from './game/seating';
import { barOf, Countdown, type Left } from './hud/clock';
import { Pointer } from './props/pointer';
import type { View } from './game/view';
import { clean, DEFAULTS, type Preferences } from './preferences';
import { Crowd, fanned, HOLD } from './people/crowd';
import type { Card, Pose } from './props/cards';
import type { Salon, SalonDebug, SalonOptions } from './types';
import { Room } from './world/room';

export type { Salon, SalonModule, SalonOptions } from './types';

/** Entry point of the lazily loaded Salon (dist/salon.js). */
export function createSalon(options: SalonOptions): Salon { return new SalonScene(options); }

/** The director is built before anyone has arrived, so its cues are passed on to whoever is there by then. */
const castHooks = (crowd: () => Crowd | undefined): Cast => ({
  topCard: () => crowd()?.topCard(), deal: (...of) => crowd()?.deal(...of), street: (...of) => crowd()?.street(...of), snap: (...of) => crowd()?.snap(...of), collect: (...of) => crowd()?.collect(...of), clear: (...of) => crowd()?.clear(...of), cut: (...of) => crowd()?.cut(...of), push: (...of) => crowd()?.push(...of),
  bet: (...of) => crowd()?.bet(...of), back: (...of) => crowd()?.back(...of), fold: (...of) => crowd()?.fold(...of), pushes: (...of) => crowd()?.pushes(...of), show: (...of) => crowd()?.show(...of), check: (...of) => crowd()?.check(...of), win: (...of) => crowd()?.win(...of), allIn: (...of) => crowd()?.allIn(...of), shuffle: (...of) => crowd()?.shuffle(...of), join: (chair) => crowd()?.join(chair), leave: (chair) => crowd()?.leave(chair),
});

/** A tall, narrow window keeps the width of the table in view instead of its height. */
const widened = (fov: number, aspect: number): number => (aspect < 1.5 ? 2 * Math.atan(Math.tan((fov * Math.PI) / 360) * Math.min(1.7, 1.5 / aspect)) * (180 / Math.PI) : fov);
const X = new Vector3(1, 0, 0), Z = new Vector3(0, 0, 1);

class SalonScene implements Salon {
  private readonly host: HTMLDivElement;
  private readonly canvas: HTMLCanvasElement;
  private readonly view: Window;
  private readonly assets: Assets;
  private renderer: WebGLRenderer | undefined;
  private post: Post | undefined;
  private room: Room | undefined;
  private look: Look | undefined;
  private head: Head | undefined;
  private director: Director | undefined;
  private plates: Plates | undefined;
  private crowd: Crowd | undefined;
  private pointer: Pointer | undefined;
  private readonly countdown = new Countdown();
  private left: Left | undefined;
  private state: TableState | undefined;
  private peeking = false;
  private peel = 0;
  private reachOut = 0;
  private readonly ray = new Raycaster();
  private readonly camera = new PerspectiveCamera(50, 16 / 9, 0.02, 40);
  private readonly governor = new Governor();
  private tier: Tier = TIERS.medium;
  private prefs: Preferences = DEFAULTS;
  private speaker: Speaker | undefined;
  private menu: Menu | undefined;
  private hint: Hint | undefined;
  /** Seconds your cards have been lying in front of you with nothing going on. */
  private lain = 0;
  private reduced = false;
  private request = 0;
  private last = 0;
  private time = 0;
  private fade = 0;
  private frames = 0;
  private average = 16;
  private failed = false;
  private disposed = false;
  private readonly undo: (() => void)[] = [];

  constructor(private readonly options: SalonOptions) {
    const { document } = options;
    this.view = document.defaultView ?? window;
    this.host = document.createElement('div');
    this.host.setAttribute('data-pnc-overlay', 'salon');
    this.host.setAttribute('aria-hidden', 'true');
    // Behind the page: PokerNow's own controls stay in front, whatever they are.
    this.host.style.cssText = 'position:fixed;inset:0;z-index:-1;pointer-events:none;background:#050303;';
    this.canvas = document.createElement('canvas');
    this.canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;';
    this.host.attachShadow({ mode: 'closed' }).append(this.canvas);
    document.documentElement.append(this.host);
    this.assets = new Assets(options.assets, options.onProgress);
    void this.open().catch((error: unknown) => this.fail(error instanceof Error ? error.message : 'The room could not be loaded.'));
  }

  private async open(): Promise<void> {
    this.prefs = clean(await this.options.preferences?.read().catch(() => undefined)); if (this.disposed) return;
    const settled = this.options.preferences?.subscribe?.((value) => { const next = clean(value); if (JSON.stringify(next) !== JSON.stringify(this.prefs)) this.adopt(next); }); if (settled) this.undo.push(settled);
    let renderer: WebGLRenderer;
    try { renderer = new WebGLRenderer({ canvas: this.canvas, antialias: false, alpha: false, powerPreference: 'high-performance', stencil: false }); }
    catch { this.fail('This browser cannot draw 3D (WebGL is unavailable).'); return; }
    this.renderer = renderer;
    renderer.outputColorSpace = SRGBColorSpace; renderer.toneMapping = NoToneMapping; renderer.shadowMap.enabled = true; renderer.shadowMap.type = PCFShadowMap; renderer.info.autoReset = false;
    const gl = renderer.getContext(), info = gl.getExtension('WEBGL_debug_renderer_info');
    this.tier = TIERS[this.prefs.quality === 'auto' ? guessTier(info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : '', this.view.navigator.hardwareConcurrency || 4) : this.prefs.quality];
    this.assets.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    const lost = (event: Event): void => { event.preventDefault(); this.fail('The graphics card dropped the scene.'); };
    this.canvas.addEventListener('webglcontextlost', lost); this.undo.push(() => this.canvas.removeEventListener('webglcontextlost', lost));

    const manifest = await this.assets.manifest();
    if (this.disposed) return;
    const room = await Room.load(this.assets, manifest, this.tier.rich);
    if (this.disposed) return;
    this.room = room;
    const you = manifest.seats[0]!;
    this.head = new Head({ x: you.x + you.nx * 0.2, y: 1.29, z: you.z + you.nz * 0.17 }); this.head.still = this.reduced || !this.prefs.sway;
    this.camera.rotation.order = 'YXZ';
    const { seats } = manifest;
    const cue = (name: Sound, x: number, z: number, strength?: number): void => this.speaker?.play(name, x, z, strength);
    const cast = castHooks(() => this.crowd); for (const what of ['check', 'fold', 'bet', 'back', 'show', 'push'] as const) { const act = cast[what] as (chair: number, ...rest: unknown[]) => void; (cast as unknown as Record<string, typeof act>)[what] = (chair, ...rest) => { this.acted.push(`${what} ${chair}`); if (this.acted.length > 400) this.acted.shift(); act(chair, ...rest); }; }
    const director = new Director(this.options.document, room.scene, manifest, this.assets.anisotropy, { cast, cue }); this.director = director;
    const crowd = new Crowd(this.assets, manifest, room.scene, () => director, this.tier.rich ? 1024 : 512, cue); this.crowd = crowd;
    const { top } = manifest.table; this.pointer = new Pointer(this.options.document, room.scene, top + 0.0012, this.assets.anisotropy, (chair) => { const standing = Boolean(director.view?.spectator); return { ...pointing(seats[chair]!, chair, standing), from: this.atRest(this.head!).position }; });
    this.plates = new Plates(this.options.document, { edge: (chair, t) => { const at = plateSpot(seats[chair]!, chair, t); return new Vector3(at.x, top + 0.052 * (1 - Math.min(1, t * 4)) + 0.004, at.z); }, bet: (chair) => director.anchor('bet', chair), pot: () => director.anchor('pot'), board: () => director.boardArea(), hand: () => director.handArea(), shown: (chair, count) => director.shownGround(chair, count), opened: (chair) => director.opened(chair), told: () => director.told(), revealed: () => director.revealed(), shared: () => director.shared(), left: (chair) => director.left(chair) });
    this.post = new Post(renderer, this.tier); room.shadows(this.tier.shadow);
    this.resize();
    room.update(0); room.capture(renderer); await crowd.open(); if (this.disposed) return;
    // PokerNow's own table stays up until everybody is in their chair, so nobody pops into place; but it never waits long.
    director.read(this.state); this.plates.read(); this.attendTable(undefined); await crowd.settled(6000); if (this.disposed) return;
    await renderer.compileAsync(room.scene, this.camera);
    if (this.disposed) return;
    this.look = new Look(this.view, this.head, {
      press: () => { this.peeking = false; }, grab: (x, y) => this.grab(x, y), release: (held) => this.letGo(held),
      hover: (x, y, control) => { this.options.document.documentElement.toggleAttribute('data-pnc-salon-hover', !control && this.overCards(x, y)); },
    });
    // The key left of 1, wherever the layout puts it: a letter could be one of PokerNow's own shortcuts, and a peek must never be taken for an action.
    const key = (event: KeyboardEvent): void => {
      if (event.code !== 'Backquote' || event.ctrlKey || event.metaKey || event.altKey || (event.target instanceof Element && event.target.matches('input,textarea,select,[contenteditable="true"]'))) return;
      if (event.type === 'keydown') { if (!event.repeat && this.director?.hero().length) { this.lifted = !this.peeking; this.peeking = true; this.pressed = event.timeStamp; } } else this.letGo(event.timeStamp - this.pressed);
    };
    this.view.addEventListener('keydown', key); this.view.addEventListener('keyup', key); this.undo.push(() => { this.view.removeEventListener('keydown', key); this.view.removeEventListener('keyup', key); this.options.document.documentElement.removeAttribute('data-pnc-salon-hover'); });
    this.speaker = new Speaker(this.view, this.prefs);
    const resize = (): void => this.resize(), visible = (): void => { const { hidden } = this.options.document; this.speaker?.hush(hidden); if (hidden) { this.halt(); this.director?.lookAway(); } else this.run(); };
    this.view.addEventListener('resize', resize); this.options.document.addEventListener('visibilitychange', visible);
    this.undo.push(() => this.view.removeEventListener('resize', resize), () => this.options.document.removeEventListener('visibilitychange', visible));
    this.draw(0.016);
    this.plates.show();
    this.hint = new Hint(this.options.document, { hold: () => this.take(), release: (held) => this.letGo(held), dismiss: () => this.prefer({ ...this.prefs, hint: false }) });
    this.menu = new Menu(this.options.document, this.prefs, { change: (next) => this.prefer(next), straighten: () => this.head?.reset(), tier: () => this.tier.name, ...(this.options.onReport ? { report: this.options.onReport } : {}), ...(this.options.onOriginal ? { original: this.options.onOriginal } : {}) });
    this.options.onReady();
    if (!this.options.document.hidden) this.run();
  }

  configure(_theme: Theme, settings: Settings): void { this.reduced = settings.reducedMotion || Boolean(this.view.matchMedia?.('(prefers-reduced-motion: reduce)').matches); if (this.head) this.head.still = this.reduced || !this.prefs.sway; }
  private prefer(next: Preferences): void { this.options.preferences?.write(next); this.adopt(next); }
  /** Live by these settings from now on, whoever chose them. */
  private adopt(next: Preferences): void {
    const rebuild = next.quality !== this.prefs.quality; if (next.show !== this.prefs.show) this.lowered = false; if (next.hint && !this.prefs.hint) this.hint?.renew(); this.prefs = next; this.menu?.sync(next); this.speaker?.configure(next); if (this.head) this.head.still = this.reduced || !next.sway;
    if (rebuild) this.options.onRestart?.();
  }
  /** Set when you put your cards down yourself; the next hand comes up again. */
  private lowered = false;
  table(state: TableState | undefined): void { this.state = state; const before = this.director?.view; this.director?.read(state); this.plates?.read(); this.attendTable(before); }
  hurry(): void { this.director?.show.hurry(); }
  /** Match people and viewpoint to the latest reading. Changing seats is a cut: the room fades back in from the new one. */
  private attendTable(before: View | undefined): void {
    const view = this.director?.view; if (!view) return; const standing = view.spectator && view.sitters.has(0);
    if (this.head) { this.head.standing = standing; } if (before && (before.viewpoint !== view.viewpoint || before.spectator !== view.spectator)) { this.fade = 0; this.head?.reset(); }
    this.crowd?.seat(view, Boolean(before));
  }

  /** Your cards, up in your hands: fanned, square to your eyes, and turned away from everyone else. */
  private holdUp(cards: Card[], eye: Vector3): void {
    const { held } = this, n = cards.length;
    cards.forEach((card, index) => {
      const side = index - (n - 1) / 2; held.position.copy(HOLD).addScaledVector(X, side * fanned(n)).setY(HOLD.y - Math.abs(side) * 0.004);
      const facing = this.toEye.subVectors(eye, HOLD).setX(0).normalize(), up = this.toTop.crossVectors(facing, X).normalize(); held.position.addScaledVector(facing, index * 0.0016);
      held.rotation.setFromRotationMatrix(this.basis.makeBasis(X, up, facing)).multiply(this.fan.setFromAxisAngle(Z, -side * 0.11)); card.raise(this.peel, held);
    });
  }
  /** Beside your cards, once they lie still: how to look at them. */
  private advise(dt: number, director: Director, plates: Plates, head: Head, up: boolean): void {
    const { hint } = this; if (!hint) return; const width = this.view.innerWidth, height = this.view.innerHeight, ground = this.prefs.hint && !up && this.peel < 0.04 && !head.turned ? director.heroGround() : []; this.lain = ground.length ? this.lain + dt : 0;
    hint.update(this.lain > 0.5 ? plates.outline(ground, this.atRest(head), width, height) : undefined, plates.occupied, { width, height }, this.reduced);
  }
  private readonly held: Pose = { position: new Vector3(), rotation: new Quaternion() };
  private readonly toEye = new Vector3();
  private readonly toTop = new Vector3();
  private readonly basis = new Matrix4();
  private readonly fan = new Quaternion();

  private overCards(x: number, y: number): boolean {
    const cards = this.director?.hero(); if (!cards?.length) return false;
    this.ray.setFromCamera(new Vector2(x, y), this.camera);
    return this.ray.intersectObjects(cards.map((card) => card.mesh), false).length > 0;
  }
  /** Take hold of your cards: a click lifts them until the next, holding lifts them until you let go. */
  private grab(x: number, y: number): boolean {
    if (!this.overCards(x, y)) return false; this.take(); return true;
  }
  private take(): void {
    const kept = this.prefs.show && !this.lowered; this.lifted = !this.peeking && !kept; if (kept) this.lowered = true; this.peeking = !kept; if (!kept) this.speaker?.play('slide', 0, HOLD.z, 0.4);
  }
  private letGo(held: number): void { if (!this.lifted || held > 350) this.peeking = false; }
  private lifted = false;
  private pressed = 0;

  private resize(): void {
    const { renderer, post, room } = this;
    if (!renderer || !post) return;
    const width = Math.max(1, this.view.innerWidth), height = Math.max(1, this.view.innerHeight), full = Math.min(this.view.devicePixelRatio || 1, 2), ratio = Math.min(full, this.tier.pixelRatio) * this.governor.scale;
    // The window always gets its own pixels; the governor decides how many of them the room is drawn with.
    renderer.setPixelRatio(full); renderer.setSize(width, height, false);
    post.resize({ width: renderer.domElement.width, height: renderer.domElement.height }, Math.round(width * ratio), Math.round(height * ratio), this.tier); room?.pixel(ratio);
    this.camera.aspect = width / height; this.camera.updateProjectionMatrix();
  }

  private run(): void { if (this.stepping || this.request || this.disposed || this.failed) return; this.last = 0; this.request = this.view.requestAnimationFrame(this.frame); }
  private halt(): void { this.view.cancelAnimationFrame(this.request); this.request = 0; }
  private readonly frame = (now: number): void => {
    this.request = this.view.requestAnimationFrame(this.frame);
    const ms = this.last ? now - this.last : 16; this.last = now;
    this.average += (ms - this.average) * 0.05;
    if (this.governor.sample(ms)) this.resize();
    try { this.draw(Math.min(ms, 100) / 1000); } catch (error) { this.fail(error instanceof Error ? error.message : 'Drawing stopped.'); }
  };

  step(dt: number, count = 1, show = true): void { this.halt(); this.stepping = true; for (let i = 0; i < count; i++) this.draw(dt, show && i === count - 1); }
  private stepping = false;

  /** What you see when you look straight ahead: the plates are laid out for that, and then stay where they are. */
  private atRest(head: Head): PerspectiveCamera {
    const { calmly: camera } = this, { x, y, z, pitch, fov } = head.calm(), wide = widened(fov, this.camera.aspect); if (camera.position.y === y && camera.aspect === this.camera.aspect) return camera;
    camera.position.set(x, y, z); camera.rotation.set(pitch, 0, 0); camera.fov = wide; camera.aspect = this.camera.aspect; camera.updateProjectionMatrix(); camera.updateMatrixWorld(); return camera;
  }
  /** Point at whoever is to act, with the time the page gives them. Their clock goes the moment they have acted, though the page may keep their plate lit a while longer. */
  private point(dt: number, view: View | undefined): void {
    const acting = view && [...view.sitters.values()].find((sitter) => sitter.deciding), now = this.view.performance.now() / 1000, turn = acting && `${acting.position}/${this.director!.moment}`, bar = acting && barOf(this.options.document);
    if (!bar) { this.left = undefined; this.countdown.rest(); } else { this.left = this.countdown.read(bar, now, turn); this.timed = turn; }
    this.pointer?.update(dt, acting && (bar || this.timed !== turn || this.state?.paused) ? acting.chair : undefined, this.left, this.reduced);
  }
  /** The turn for which there was last a clock. */
  private timed: string | undefined;
  private readonly calmly = new PerspectiveCamera(66, 0, 0.02, 40);

  private draw(dt: number, visible = true): void {
    const { renderer, post, room, head, camera } = this;
    if (!renderer || !post || !room || !head) return;
    this.time += dt; this.frames++;
    this.fade = Math.min(1, this.fade + dt / 1.4);
    const pose = head.update(dt);
    camera.position.set(pose.x, pose.y, pose.z); camera.rotation.set(pose.pitch, pose.yaw, pose.roll);
    const fov = widened(pose.fov, camera.aspect);
    if (Math.abs(camera.fov - fov) > 0.01) { camera.fov = fov; camera.updateProjectionMatrix(); }
    const { director, plates } = this;
    if (director) {
      if (!director.hero().length) { this.peeking = false; this.lowered = false; }
      const up = !director.showing && (this.peeking || (this.prefs.show && !this.lowered && director.hero().length > 0 && director.show.idle));
      // The hands take hold first and bring the cards up; on the way down they let go once the cards are back on the cloth.
      const holding = up || (this.peel > 0.05 && !director.showing && director.hero().length > 0);
      this.reachOut += ((holding ? 1 : 0) - this.reachOut) * ease(holding ? 13 : 7, dt); this.peel += ((up && this.reachOut > 0.86 ? 1 : 0) - this.peel) * ease(up ? 9 : 12, dt);
      this.crowd?.peek(this.reachOut, this.peel, camera.position, director.hero().length, director.heroSpot());
      head.attend(this.peeking ? { yaw: 0, pitch: -0.2, lean: 0.34 } : undefined);
      this.point(dt, director.view); director.update(dt); this.holdUp(director.hero(), camera.position); this.crowd?.update(dt, camera.position); camera.updateMatrixWorld(); this.speaker?.listen(camera); plates?.update(director.view, camera, this.atRest(head), this.view.innerWidth, this.view.innerHeight, this.time, head.turned); if (plates) this.advise(dt, director, plates, head, up);
    }
    room.update(this.reduced ? 0 : this.time); if (!visible) return;
    renderer.info.reset();
    post.grade.uniforms.uFade!.value = this.fade * this.fade * (3 - 2 * this.fade);
    post.render(room.scene, camera, this.time, [...(this.pointer?.readable() ?? []), ...(director?.readable() ?? [])]);
  }

  private fail(reason: string): void {
    if (this.failed || this.disposed) return;
    this.failed = true; this.halt(); this.menu?.dispose(); this.hint?.dispose(); this.speaker?.dispose(); this.plates?.hide(); this.host.style.display = 'none';
    this.options.onFail(reason);
  }

  hands(): unknown { return this.crowd?.hands() ?? []; }
  aim(yaw: number, pitch: number, lean = 0): void { this.head?.reset(); this.head?.turn(yaw, pitch); this.head?.leanBy(lean); }

  /** What the people at the table did last, for tests: a word and a chair. */
  private readonly acted: string[] = [];
  debug(): SalonDebug {
    const info = this.renderer?.info.render;
    return { ready: this.frames > 0, quality: this.tier.name, scale: this.governor.scale, frames: this.frames, fps: Math.round(1000 / this.average), calls: info?.calls ?? 0, triangles: info?.triangles ?? 0,
      yaw: this.camera.rotation.y, pitch: this.camera.rotation.x, chips: this.director?.chips.count ?? 0, people: this.crowd?.count ?? 0, cards: (this.director?.boardCards().length ?? 0) + (this.director?.hero().length ?? 0), backlog: this.director?.show.backlog ?? 0, sound: this.speaker?.running ?? false, muted: this.prefs.muted, peel: this.peel, piles: this.director?.counted() ?? {}, pointer: this.pointer?.says ?? { chair: undefined, text: '' }, acted: [...this.acted], open: this.director?.shownHands ?? [], hint: this.hint?.says };
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true; this.halt(); this.look?.dispose(); this.menu?.dispose(); this.hint?.dispose(); this.speaker?.dispose();
    for (const undo of this.undo.splice(0)) undo();
    this.plates?.dispose(); this.crowd?.dispose(); this.pointer?.dispose(); this.director?.dispose(); this.post?.dispose(); this.assets.dispose();
    this.renderer?.renderLists.dispose(); this.renderer?.dispose(); this.renderer?.forceContextLoss();
    this.host.remove();
  }
}
