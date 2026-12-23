import { Quaternion, Vector3 } from 'three';

/** What art/salon/pack_people.py writes. */
export interface ClipSpec { frames: number; fps: number; quats: number; hips: number }
export interface PersonSpec { id: string; hip: number; parts: Record<string, { map: string; nor?: string; arm?: string; alpha?: boolean }> }
export interface PeopleManifest { bones: string[]; clips: Record<string, ClipSpec>; dealer: PersonSpec; cast: PersonSpec[]; arms: PersonSpec }

/** One captured performance: a rotation per bone per frame, and where the hips are. */
export class Clip {
  readonly length: number;
  constructor(readonly name: string, private readonly spec: ClipSpec, private readonly quats: Int16Array, private readonly hips: Float32Array, readonly bones: number) { this.length = (spec.frames - 1) / spec.fps; }
  /** Write the pose at `time` (seconds, clamped) into the given arrays. */
  sample(time: number, into: Quaternion[], hips: Vector3): void {
    const at = Math.min(this.spec.frames - 1.001, Math.max(0, time * this.spec.fps)), frame = Math.floor(at), mix = at - frame, stride = this.bones * 4, a = frame * stride, b = a + stride, { quats } = this;
    for (let bone = 0; bone < this.bones; bone++) {
      const i = a + bone * 4, j = b + bone * 4;
      into[bone]!.set(quats[i]! + (quats[j]! - quats[i]!) * mix, quats[i + 1]! + (quats[j + 1]! - quats[i + 1]!) * mix, quats[i + 2]! + (quats[j + 2]! - quats[i + 2]!) * mix, quats[i + 3]! + (quats[j + 3]! - quats[i + 3]!) * mix).normalize();
    }
    const h = frame * 3; hips.set(this.hips[h]! + (this.hips[h + 3]! - this.hips[h]!) * mix, this.hips[h + 1]! + (this.hips[h + 4]! - this.hips[h + 1]!) * mix, this.hips[h + 2]! + (this.hips[h + 5]! - this.hips[h + 2]!) * mix);
  }
}

export function openClips(manifest: PeopleManifest, data: ArrayBuffer): Map<string, Clip> {
  const bones = manifest.bones.length;
  return new Map(Object.entries(manifest.clips).map(([name, spec]) => [name, new Clip(name, spec, new Int16Array(data, spec.quats, spec.frames * bones * 4), new Float32Array(data, spec.hips, spec.frames * 3), bones)]));
}

interface Layer { clip: Clip; time: number; loop: boolean; weight: number; fade: number; speed: number }

/**
 * Plays performances and blends between them. A loop is never replayed from its first
 * frame: it runs to its end and fades back into itself, so no seam ever shows.
 */
export class Performer {
  readonly pose: Quaternion[];
  readonly hips = new Vector3();
  private layers: Layer[] = [];
  private readonly scratch: Quaternion[];
  private readonly scratchHips = new Vector3();
  constructor(readonly bones: number) { this.pose = Array.from({ length: bones }, () => new Quaternion()); this.scratch = Array.from({ length: bones }, () => new Quaternion()); }
  get current(): string | undefined { return this.layers.at(-1)?.clip.name; }
  /** Seconds left of what is playing. */
  get left(): number { const top = this.layers.at(-1); return top ? (top.clip.length - top.time) / top.speed : 0; }
  play(clip: Clip, { fade = 0.6, loop = false, at = 0, speed = 1 } = {}): void { this.layers.push({ clip, time: at, loop, weight: this.layers.length ? 0 : 1, fade: Math.max(0.01, fade), speed }); if (this.layers.length > 4) this.layers.splice(0, 1); }
  update(dt: number): void {
    const top = this.layers.at(-1); if (!top) return;
    for (const layer of this.layers) layer.time += dt * layer.speed;
    // A walk cycle meets itself exactly; anything longer fades back into its own beginning.
    if (top.loop && top.clip.length < 2) top.time %= top.clip.length;
    else if (top.loop && top.time > top.clip.length - 0.9) this.play(top.clip, { fade: 0.85, loop: true, at: 0, speed: top.speed });
    const newest = this.layers.at(-1)!; newest.weight = Math.min(1, newest.weight + dt / newest.fade);
    if (newest.weight >= 1) this.layers = [newest];
    this.layers.forEach((layer, index) => {
      layer.clip.sample(layer.time, index ? this.scratch : this.pose, index ? this.scratchHips : this.hips);
      if (index) { const w = layer.weight * layer.weight * (3 - 2 * layer.weight); for (let bone = 0; bone < this.bones; bone++) this.pose[bone]!.slerp(this.scratch[bone]!, w); this.hips.lerp(this.scratchHips, w); }
    });
  }
}
