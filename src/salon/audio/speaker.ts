import type { Camera } from 'three';
import { Vector3 } from 'three';
import { bed, reverb, strike, type Bed, type Sound } from './foley';

export interface Levels { sound: number; ambience: number; muted: boolean }
const TAKES: Record<Sound, number> = { slide: 5, flip: 3, shuffle: 2, riffle: 3, chip: 6, chips: 4, sweep: 2, push: 2, tap: 3, chair: 2, step: 4 };
const TRIM: Record<Sound, number> = { slide: 0.7, flip: 0.8, shuffle: 0.75, riffle: 0.75, chip: 0.7, chips: 0.8, sweep: 0.7, push: 0.8, tap: 0.9, chair: 0.8, step: 0.5 };
/** Where the room's own sounds come from. */
const BEDS: Record<Bed, { at: [number, number, number]; gain: number }> = { rain: { at: [-3.9, 1.8, -0.6], gain: 0.9 }, fire: { at: [3.8, 0.5, -0.75], gain: 1 }, room: { at: [0, 2.6, -2], gain: 0.8 } };
const VOICES = 22;

/**
 * Puts sounds where they happen. The browser only lets a page make noise after someone has
 * pressed something, so nothing is even built until the first click or key.
 */
export class Speaker {
  private context: AudioContext | undefined;
  private master!: GainNode;
  private effects!: GainNode;
  private ambience!: GainNode;
  private room!: ConvolverNode;
  private readonly buffers = new Map<string, AudioBuffer>();
  private voices = 0;
  private turn = 0;
  private hidden = false;
  private readonly undo: (() => void)[] = [];
  private readonly forward = new Vector3();
  private readonly up = new Vector3();
  constructor(private readonly view: Window, private levels: Levels) {
    const wake = (): void => { this.wake(); };
    for (const type of ['pointerdown', 'keydown'] as const) { view.addEventListener(type, wake, { capture: true, passive: true }); this.undo.push(() => view.removeEventListener(type, wake, { capture: true })); }
  }
  get running(): boolean { return this.context?.state === 'running'; }

  private wake(): void {
    if (this.levels.muted || this.hidden) return;
    if (this.context) { if (this.context.state === 'suspended') void this.context.resume().catch(() => {}); return; }
    const Context = (this.view as Window & { AudioContext?: typeof AudioContext }).AudioContext; if (!Context) return;
    let context: AudioContext; try { context = new Context({ latencyHint: 'interactive' }); } catch { return; }
    this.context = context; const limit = context.createDynamicsCompressor(); limit.threshold.value = -9; limit.ratio.value = 8; limit.attack.value = 0.002; limit.release.value = 0.16;
    this.master = context.createGain(); this.master.gain.value = 0; this.effects = context.createGain(); this.ambience = context.createGain(); this.room = context.createConvolver();
    const answer = context.createBuffer(2, Math.ceil(context.sampleRate * 0.62), context.sampleRate); for (const side of [0, 1]) answer.copyToChannel(new Float32Array(reverb(context.sampleRate, side)), side); this.room.buffer = answer;
    const wet = context.createGain(); wet.gain.value = 0.22; this.effects.connect(this.master); this.effects.connect(this.room); this.room.connect(wet).connect(this.master); this.ambience.connect(this.master); this.master.connect(limit).connect(context.destination);
    this.apply(1.5);
    // One bed at a time, between frames, so waking the room never drops one.
    (['fire', 'rain', 'room'] as const).forEach((kind, index) => { const timer = this.view.setTimeout(() => this.lay(kind), 120 + index * 260); this.undo.push(() => this.view.clearTimeout(timer)); });
  }
  private lay(kind: Bed): void {
    const { context } = this; if (!context) return; const samples = bed(kind, context.sampleRate), buffer = context.createBuffer(1, samples.length, context.sampleRate); buffer.copyToChannel(new Float32Array(samples), 0);
    const source = context.createBufferSource(), gain = context.createGain(); source.buffer = buffer; source.loop = true; gain.gain.value = BEDS[kind].gain; source.connect(gain).connect(this.place(...BEDS[kind].at, 2.4)).connect(this.ambience); source.start();
  }
  private place(x: number, y: number, z: number, near: number): PannerNode {
    const node = this.context!.createPanner(); node.panningModel = 'HRTF'; node.distanceModel = 'inverse'; node.refDistance = near; node.rolloffFactor = 0.8; node.positionX.value = x; node.positionY.value = y; node.positionZ.value = z; return node;
  }
  configure(levels: Levels): void { this.levels = levels; if (this.context) { this.apply(0.12); if (levels.muted) { const { context } = this; this.view.setTimeout(() => { if (this.levels.muted) void context.suspend().catch(() => {}); }, 400); } } if (!levels.muted) this.wake(); }
  private apply(time: number): void {
    const { context, levels } = this; if (!context) return; const now = context.currentTime, set = (node: GainNode, value: number): void => { node.gain.cancelScheduledValues(now); node.gain.setTargetAtTime(value, now, time / 3); };
    // Loudness is heard on a curve; the slider should feel even.
    set(this.master, levels.muted || this.hidden ? 0 : 1); set(this.effects, levels.sound ** 1.7 * 1.5); set(this.ambience, levels.ambience ** 1.7 * 1.5);
  }
  /** Nothing plays from a tab nobody is looking at. */
  hush(hidden: boolean): void { this.hidden = hidden; const { context } = this; if (!context) return; if (hidden) void context.suspend().catch(() => {}); else if (!this.levels.muted) void context.resume().then(() => this.apply(0.4)).catch(() => {}); }

  play(sound: Sound, x: number, z: number, strength = 1, y = 0.8): void {
    const { context } = this; if (!context || context.state !== 'running' || this.levels.muted || this.levels.sound <= 0 || this.voices >= VOICES) return;
    const take = this.turn++ % TAKES[sound], key = `${sound}${take}`; let buffer = this.buffers.get(key);
    if (!buffer) { const samples = strike(sound, context.sampleRate, take); buffer = context.createBuffer(1, samples.length, context.sampleRate); buffer.copyToChannel(new Float32Array(samples), 0); this.buffers.set(key, buffer); }
    const source = context.createBufferSource(), gain = context.createGain(); source.buffer = buffer; source.playbackRate.value = 0.95 + Math.random() * 0.1; gain.gain.value = TRIM[sound] * (0.45 + 0.55 * strength) * (0.9 + Math.random() * 0.2);
    this.voices++; const panner = this.place(x, y, z, 1.1); source.onended = () => { this.voices--; panner.disconnect(); gain.disconnect(); }; source.connect(gain).connect(panner).connect(this.effects); source.start();
  }
  /** Your ears go where your head goes. */
  listen(camera: Camera): void {
    const { context } = this; if (!context) return; const { listener } = context, e = camera.matrixWorld.elements; this.forward.set(-e[8]!, -e[9]!, -e[10]!); this.up.set(e[4]!, e[5]!, e[6]!);
    if (!listener.positionX) return; listener.positionX.value = e[12]!; listener.positionY.value = e[13]!; listener.positionZ.value = e[14]!; listener.forwardX.value = this.forward.x; listener.forwardY.value = this.forward.y; listener.forwardZ.value = this.forward.z; listener.upX.value = this.up.x; listener.upY.value = this.up.y; listener.upZ.value = this.up.z;
  }
  dispose(): void { for (const undo of this.undo.splice(0)) undo(); const { context } = this; this.context = undefined; this.buffers.clear(); if (context && context.state !== 'closed') void context.close().catch(() => {}); }
}
