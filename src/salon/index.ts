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
import { Plates } from './hud/plates';
import { Crowd, HOLD } from './people/crowd';
import type { Card, Pose } from './props/cards';
import type { Quality, Salon, SalonDebug, SalonOptions } from './types';
import { Room } from './world/room';

export type { Salon, SalonModule, SalonOptions } from './types';

/** Entry point of the lazily loaded Salon (dist/salon.js). */
export function createSalon(options: SalonOptions): Salon { return new SalonScene(options); }

/** The director is built before anyone has arrived, so its cues are passed on to whoever is there by then. */
const castHooks = (crowd: () => Crowd | undefined): Cast => ({
  pitch: (chair, delay) => crowd()?.pitch(chair, delay), street: (cards, delay, from) => crowd()?.street(cards, delay, from), gather: (delay) => crowd()?.gather(delay), push: (chair, delay) => crowd()?.push(chair, delay),
  bet: (chair, delay, big) => crowd()?.bet(chair, delay, big), fold: (chair, delay) => crowd()?.fold(chair, delay), check: (chair, delay) => crowd()?.check(chair, delay), win: (chair, delay) => crowd()?.win(chair, delay), join: (chair) => crowd()?.join(chair), leave: (chair) => crowd()?.leave(chair),
});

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
  private state: TableState | undefined;
  private peeking = false;
  private peel = 0;
  private reachOut = 0;
  private readonly ray = new Raycaster();
  private readonly camera = new PerspectiveCamera(50, 16 / 9, 0.02, 40);
  private readonly governor = new Governor();
  private tier: Tier = TIERS.medium;
  private wanted: Quality | 'auto' = 'auto';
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
    let renderer: WebGLRenderer;
    try { renderer = new WebGLRenderer({ canvas: this.canvas, antialias: false, alpha: false, powerPreference: 'high-performance', stencil: false }); }
    catch { this.fail('This browser cannot draw 3D (WebGL is unavailable).'); return; }
    this.renderer = renderer;
    renderer.outputColorSpace = SRGBColorSpace; renderer.toneMapping = NoToneMapping; renderer.shadowMap.enabled = true; renderer.shadowMap.type = PCFShadowMap; renderer.info.autoReset = false;
    const gl = renderer.getContext(), info = gl.getExtension('WEBGL_debug_renderer_info');
    this.tier = TIERS[this.wanted === 'auto' ? guessTier(info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : '', this.view.navigator.hardwareConcurrency || 4) : this.wanted];
    this.assets.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    const lost = (event: Event): void => { event.preventDefault(); this.fail('The graphics card dropped the scene.'); };
    this.canvas.addEventListener('webglcontextlost', lost); this.undo.push(() => this.canvas.removeEventListener('webglcontextlost', lost));

    const manifest = await this.assets.manifest();
    if (this.disposed) return;
    const room = await Room.load(this.assets, manifest, this.tier.rich);
    if (this.disposed) return;
    this.room = room;
    const you = manifest.seats[0]!;
    this.head = new Head({ x: you.x + you.nx * 0.2, y: 1.29, z: you.z + you.nz * 0.17 }); this.head.still = this.reduced;
    this.camera.rotation.order = 'YXZ';
    const director = new Director(this.options.document, room.scene, manifest, this.assets.anisotropy, { cast: { ...castHooks(() => this.crowd) } }); this.director = director;
    const crowd = new Crowd(this.assets, manifest, room.scene, () => director, this.tier.rich ? 1024 : 512); this.crowd = crowd;
    const head = new Vector3(), seats = manifest.seats;
    this.plates = new Plates(this.options.document, { head: (chair) => head.set(seats[chair]!.x + seats[chair]!.nx * 0.2, 1.47, seats[chair]!.z + seats[chair]!.nz * 0.2), bet: (chair) => director.anchor('bet', chair), pot: () => director.anchor('pot'), stack: () => director.anchor('stack').add(new Vector3(-0.03, 0.075, -0.02)) });
    this.post = new Post(renderer, this.tier); room.shadows(this.tier.shadow);
    this.resize();
    room.update(0); room.capture(renderer); await crowd.open(); if (this.disposed) return;
    await renderer.compileAsync(room.scene, this.camera);
    if (this.disposed) return;
    this.look = new Look(this.view, this.head, {
      press: () => { this.peeking = false; }, grab: (x, y) => this.grab(x, y), release: (held) => this.letGo(held),
      hover: (x, y, control) => { this.options.document.documentElement.toggleAttribute('data-pnc-salon-hover', !control && this.overCards(x, y)); },
    });
    const key = (event: KeyboardEvent): void => {
      if (event.key.toLowerCase() !== 'e' || event.ctrlKey || event.metaKey || event.altKey || (event.target instanceof Element && event.target.matches('input,textarea,select,[contenteditable="true"]'))) return;
      if (event.type === 'keydown') { if (!event.repeat && this.director?.hero().length) { this.lifted = !this.peeking; this.peeking = true; this.pressed = performance.now(); } } else this.letGo(performance.now() - this.pressed);
    };
    this.view.addEventListener('keydown', key); this.view.addEventListener('keyup', key); this.undo.push(() => { this.view.removeEventListener('keydown', key); this.view.removeEventListener('keyup', key); this.options.document.documentElement.removeAttribute('data-pnc-salon-hover'); });
    director.read(this.state); if (director.view) crowd.seat(director.view);
    const resize = (): void => this.resize(), visible = (): void => { if (this.options.document.hidden) this.halt(); else this.run(); };
    this.view.addEventListener('resize', resize); this.options.document.addEventListener('visibilitychange', visible);
    this.undo.push(() => this.view.removeEventListener('resize', resize), () => this.options.document.removeEventListener('visibilitychange', visible));
    this.draw(0.016);
    this.plates.show();
    this.options.onReady();
    if (!this.options.document.hidden) this.run();
  }

  configure(_theme: Theme, settings: Settings): void { this.reduced = settings.reducedMotion; if (this.head) this.head.still = this.reduced; }
  table(state: TableState | undefined): void { this.state = state; this.director?.read(state); if (this.director?.view) this.crowd?.seat(this.director.view, true); }

  /** Your cards, up in your hands: fanned, square to your eyes, and turned away from everyone else. */
  private holdUp(cards: Card[], eye: Vector3): void {
    const { held } = this, n = cards.length;
    cards.forEach((card, index) => {
      const side = index - (n - 1) / 2; held.position.copy(HOLD).addScaledVector(X, side * Math.min(0.074, 0.2 / Math.max(1, n - 1))).setY(HOLD.y - Math.abs(side) * 0.004);
      const facing = this.toEye.subVectors(eye, HOLD).setX(0).normalize(), up = this.toTop.crossVectors(facing, X).normalize(); held.position.addScaledVector(facing, index * 0.0016);
      held.rotation.setFromRotationMatrix(this.basis.makeBasis(X, up, facing)).multiply(this.fan.setFromAxisAngle(Z, -side * 0.11)); card.raise(this.peel, held);
    });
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
    if (!this.overCards(x, y)) return false;
    this.lifted = !this.peeking; this.peeking = true;
    return true;
  }
  private letGo(held: number): void { if (!this.lifted || held > 350) this.peeking = false; }
  private lifted = false;
  private pressed = 0;

  private resize(): void {
    const { renderer, post, room } = this;
    if (!renderer || !post) return;
    const width = Math.max(1, this.view.innerWidth), height = Math.max(1, this.view.innerHeight), ratio = Math.min(this.view.devicePixelRatio || 1, this.tier.pixelRatio) * this.governor.scale;
    renderer.setPixelRatio(ratio); renderer.setSize(width, height, false);
    post.resize(Math.round(width * ratio), Math.round(height * ratio), this.tier); room?.pixel(ratio);
    this.camera.aspect = width / height; this.camera.updateProjectionMatrix();
  }

  private run(): void { if (this.request || this.disposed || this.failed) return; this.last = 0; this.request = this.view.requestAnimationFrame(this.frame); }
  private halt(): void { this.view.cancelAnimationFrame(this.request); this.request = 0; }
  private readonly frame = (now: number): void => {
    this.request = this.view.requestAnimationFrame(this.frame);
    const ms = this.last ? now - this.last : 16; this.last = now;
    this.average += (ms - this.average) * 0.05;
    if (this.governor.sample(ms)) this.resize();
    try { this.draw(Math.min(ms, 100) / 1000); } catch (error) { this.fail(error instanceof Error ? error.message : 'Drawing stopped.'); }
  };

  private draw(dt: number): void {
    const { renderer, post, room, head, camera } = this;
    if (!renderer || !post || !room || !head) return;
    this.time += dt; this.frames++;
    this.fade = Math.min(1, this.fade + dt / 1.4);
    const pose = head.update(dt);
    camera.position.set(pose.x, pose.y, pose.z); camera.rotation.set(pose.pitch, pose.yaw, pose.roll);
    // A tall, narrow window keeps the width of the table in view instead of its height.
    const fov = camera.aspect < 1.5 ? 2 * Math.atan(Math.tan((pose.fov * Math.PI) / 360) * Math.min(1.7, 1.5 / camera.aspect)) * (180 / Math.PI) : pose.fov;
    if (Math.abs(camera.fov - fov) > 0.01) { camera.fov = fov; camera.updateProjectionMatrix(); }
    const { director, plates } = this;
    if (director) {
      if (!director.hero().length) this.peeking = false;
      // The hands arrive first, then the cards come up between them.
      this.reachOut += ((this.peeking ? 1 : 0) - this.reachOut) * ease(this.peeking ? 8 : 6, dt); this.crowd?.peek(this.reachOut);
      this.peel += ((this.peeking && this.reachOut > 0.72 ? 1 : 0) - this.peel) * ease(this.peeking ? 8 : 12, dt);
      head.attend(this.peeking ? { yaw: 0, pitch: -0.27, lean: 0.3 } : undefined);
      director.update(dt); this.holdUp(director.hero(), camera.position); this.crowd?.update(dt, camera.position); camera.updateMatrixWorld(); plates?.update(director.view, camera, this.view.innerWidth, this.view.innerHeight, this.time);
    }
    room.update(this.reduced ? 0 : this.time);
    renderer.info.reset();
    post.grade.uniforms.uFade!.value = this.fade * this.fade * (3 - 2 * this.fade);
    post.render(room.scene, camera, this.time);
  }

  private fail(reason: string): void {
    if (this.failed || this.disposed) return;
    this.failed = true; this.halt(); this.plates?.hide(); this.host.style.display = 'none';
    this.options.onFail(reason);
  }

  aim(yaw: number, pitch: number, lean = 0): void { this.head?.reset(); this.head?.turn(yaw, pitch); this.head?.leanBy(lean); }

  debug(): SalonDebug {
    const info = this.renderer?.info.render;
    return { ready: this.frames > 0, quality: this.tier.name, scale: this.governor.scale, frames: this.frames, fps: Math.round(1000 / this.average), calls: info?.calls ?? 0, triangles: info?.triangles ?? 0,
      yaw: this.camera.rotation.y, pitch: this.camera.rotation.x, chips: this.director?.chips.count ?? 0, people: this.crowd?.count ?? 0, cards: (this.director?.boardCards().length ?? 0) + (this.director?.hero().length ?? 0), backlog: this.director?.show.backlog ?? 0, peel: this.peel };
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true; this.halt(); this.look?.dispose();
    for (const undo of this.undo.splice(0)) undo();
    this.plates?.dispose(); this.crowd?.dispose(); this.director?.dispose(); this.post?.dispose(); this.assets.dispose();
    this.renderer?.renderLists.dispose(); this.renderer?.dispose(); this.renderer?.forceContextLoss();
    this.host.remove();
  }
}
