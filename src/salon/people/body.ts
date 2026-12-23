import { Bone, Group, Matrix4, Quaternion, SkinnedMesh, Vector3, type Object3D } from 'three';
import type { Clip, PeopleManifest } from './motion';
import { Performer } from './motion';

const clamp = (value: number, low: number, high: number): number => Math.min(high, Math.max(low, value));
const v1 = new Vector3(), v2 = new Vector3(), v3 = new Vector3(), v4 = new Vector3(), v5 = new Vector3(), q1 = new Quaternion(), q2 = new Quaternion(), q3 = new Quaternion(), m1 = new Matrix4();
const Z = new Vector3(0, 0, 1);

/** Where a hand should be. Fingers point along `along`, the palm faces `palm`; both are world directions. */
export interface Grip { at: Vector3; along: Vector3; palm: Vector3; /** 0 open … 1 fist, per finger from thumb to little. */ curl: readonly number[]; weight: number; /** Which way the elbow leans. */ elbow?: Vector3; /** Something the thumb closes on. */ thumb?: Vector3 | undefined; /** How firmly it does, 0–1. */ press?: number }
export const grip = (): Grip => ({ at: new Vector3(), along: new Vector3(0, 0, 1), palm: new Vector3(0, -1, 0), curl: HANDS.rest, weight: 0 });
/** Finger shapes, thumb first. */
export const HANDS = {
  rest: [0.25, 0.22, 0.28, 0.34, 0.4], flat: [0.05, 0.02, 0.02, 0.03, 0.06], pinch: [0.62, 0.62, 0.66, 0.7, 0.78], push: [0.2, 0.16, 0.14, 0.18, 0.26], cup: [0.36, 0.4, 0.42, 0.44, 0.48], hold: [0.7, 0.46, 0.5, 0.55, 0.62], tap: [0.4, 0.12, 0.2, 0.62, 0.72], cards: [0.12, 0.08, 0.1, 0.14, 0.2], fist: [0.8, 0.95, 0.98, 0.98, 0.95], deck: [0.5, 0.52, 0.55, 0.58, 0.6],
} as const satisfies Record<string, readonly number[]>;

/**
 * A person: a captured performance underneath, and on top of it the things that must be
 * exact right now. The eyes and head find what they are looking at, the lids blink, and a
 * hand that has something to do is placed by inverse kinematics while the rest of the body
 * carries on.
 */
export class Body {
  readonly root = new Group();
  readonly performer: Performer;
  readonly bones = new Map<string, Bone>();
  readonly left = grip();
  readonly right = grip();
  /** World point the person is looking at, or undefined to leave their gaze to the performance. */
  gaze: Vector3 | undefined;
  /** How far they may turn to follow it. */
  attention = 1;
  /** Leaning over the table, in radians, shared along the spine. Reaching far adds to it by itself. */
  lean = 0;
  /** How much longer the arms may grow to reach something, instead of the body bowing. Only for your own arms, whose shoulders must stay behind your eyes. */
  elastic = 0;
  private readonly limbs = new Map<string, Vector3>();
  private bow = 0;
  /** The furthest they will bend to reach something. */
  stoop = 0.75;
  /** Walk on the spot: the path moves the person, not the captured hips. */
  inPlace = false;
  /** Extra seat height, and how standing poses scale to this person's legs. */
  lift = 0;
  legs = 1;
  private readonly driven: (Bone | undefined)[];
  private readonly lids: { bone: Bone; rest: Quaternion; sign: number }[] = [];
  private readonly eyes: { bone: Bone; rest: Quaternion }[] = [];
  private lookYaw = 0;
  private lookPitch = 0;
  private eyeYaw = 0;
  private eyePitch = 0;
  private blink = 0;
  private nextBlink = 1 + Math.random() * 4;
  private time = Math.random() * 50;
  readonly meshes: SkinnedMesh[] = [];

  constructor(model: Object3D, manifest: PeopleManifest) {
    this.root.add(model);
    model.traverse((node) => { if ((node as Bone).isBone) this.bones.set(node.name, node as Bone); if ((node as SkinnedMesh).isSkinnedMesh) { const mesh = node as SkinnedMesh; mesh.frustumCulled = false; mesh.receiveShadow = true; // Strips of hair would draw hard-edged patches on the head beneath them.
      mesh.castShadow = (mesh.material as { name?: string }).name !== 'opacity'; this.meshes.push(mesh); } });
    this.driven = manifest.bones.map((name) => this.bones.get(name.replace(' ', '_'))); this.performer = new Performer(manifest.bones.length);
    for (const [name, sign] of [['REyeBlinkTop', 1], ['LEyeBlinkTop', 1], ['REyeBlinkBottom', -0.25], ['LEyeBlinkBottom', -0.25]] as const) { const bone = this.bones.get(name); if (bone) this.lids.push({ bone, rest: bone.quaternion.clone(), sign }); }
    for (const name of ['REye', 'LEye']) { const bone = this.bones.get(name); if (bone) this.eyes.push({ bone, rest: bone.quaternion.clone() }); }
  }

  play(clip: Clip | undefined, options?: { fade?: number; loop?: boolean; at?: number; speed?: number }): void { if (clip) this.performer.play(clip, options); }

  update(dt: number): void {
    this.time += dt; this.performer.update(dt);
    const { pose, hips } = this.performer;
    this.driven.forEach((bone, index) => { bone?.quaternion.copy(pose[index]!); });
    const pelvis = this.driven[0]; if (pelvis) pelvis.position.set(this.inPlace ? 0 : hips.x, (hips.y > 0.75 ? hips.y * this.legs : hips.y) + (hips.y > 0.75 ? 0 : this.lift), this.inPlace ? 0 : hips.z);
    this.root.updateWorldMatrix(true, true);
    let far = 0; for (const [side, hold] of [['L', this.left], ['R', this.right]] as const) if (hold.weight > 0.05) { const shoulder = this.bones.get(`${side}_UpperArm`)?.getWorldPosition(v1); if (shoulder) far = Math.max(far, (shoulder.distanceTo(hold.at) - 0.5) * hold.weight); }
    this.bow += (this.lean + clamp(far * 1.9, 0, this.stoop) - this.bow) * (1 - Math.exp(-9 * dt));
    if (Math.abs(this.bow) > 0.002) for (const name of ['Spine', 'Spine1', 'Spine2']) { const bone = this.bones.get(name); if (bone) this.turn(bone, 0, -this.bow / 3); }
    this.look(dt); this.blinking(dt);
    if (this.left.weight > 0.001) this.place('L', this.left);
    if (this.right.weight > 0.001) this.place('R', this.right);
  }

  /** Turn neck and head towards the gaze, with the eyes arriving first. */
  private look(dt: number): void {
    const head = this.bones.get('Head'), neck = this.bones.get('Neck'); if (!head || !neck) return;
    let yaw = 0, pitch = 0;
    if (this.gaze) {
      head.getWorldPosition(v1); this.root.worldToLocal(v2.copy(this.gaze)); this.root.worldToLocal(v1);
      // The performance already points the head somewhere: only add what is missing.
      const face = v3.set(0, 1, 0).applyQuaternion(head.getWorldQuaternion(q1)).applyQuaternion(this.root.getWorldQuaternion(q2).invert()), d = v2.sub(v1), flat = Math.hypot(d.x, d.z), faceFlat = Math.hypot(face.x, face.z);
      yaw = clamp(Math.atan2(d.x, d.z) - Math.atan2(face.x, face.z), -1.15, 1.15); pitch = clamp(Math.atan2(d.y, flat) - Math.atan2(face.y, faceFlat), -0.55, 0.4);
    }
    const wide = Math.max(0, Math.abs(yaw) - 0.12) * Math.sign(yaw), k = 1 - Math.exp(-3.4 * dt), quick = 1 - Math.exp(-14 * dt);
    this.lookYaw += (wide * this.attention - this.lookYaw) * k; this.lookPitch += (pitch * this.attention * 0.8 - this.lookPitch) * k;
    this.eyeYaw += (clamp(yaw - this.lookYaw, -0.5, 0.5) - this.eyeYaw) * quick; this.eyePitch += (clamp(pitch - this.lookPitch, -0.3, 0.25) - this.eyePitch) * quick;
    if (Math.abs(this.lookYaw) + Math.abs(this.lookPitch) > 1e-4) for (const [bone, share] of [[neck, 0.42], [head, 0.58]] as const) this.turn(bone, this.lookYaw * share, this.lookPitch * share);
    // Small, quick saccades: nobody holds their eyes perfectly still.
    const jitter = Math.floor(this.time * 1.7), sx = (Math.sin(jitter * 12.9898) * 0.5) * 0.05, sy = Math.sin(jitter * 78.233) * 0.02;
    for (const { bone, rest } of this.eyes) { bone.quaternion.copy(rest); bone.updateWorldMatrix(true, false); this.turn(bone, this.eyeYaw + sx, this.eyePitch + sy); }
  }
  /** Rotate a bone in the person's own frame: yaw about up, pitch about their left-right axis. */
  private turn(bone: Bone, yaw: number, pitch: number): void {
    this.root.getWorldQuaternion(q1); q2.setFromAxisAngle(v4.set(0, 1, 0), yaw).multiply(q3.setFromAxisAngle(v5.set(1, 0, 0), -pitch)); q2.premultiply(q1).multiply(q1.invert());
    bone.getWorldQuaternion(q3).premultiply(q2); this.setWorld(bone, q3);
  }
  private setWorld(bone: Bone, world: Quaternion): void { bone.parent!.getWorldQuaternion(q1).invert(); bone.quaternion.copy(q1.multiply(world)); bone.updateWorldMatrix(false, true); }

  private blinking(dt: number): void {
    this.nextBlink -= dt; if (this.nextBlink < 0) { this.blink = 1; this.nextBlink = 1.8 + Math.random() * 4.5; }
    this.blink = Math.max(0, this.blink - dt * 6.5); const shut = Math.sin(Math.min(1, this.blink) * Math.PI) + Math.max(0, -this.eyePitch) * 0.6;
    for (const { bone, rest, sign } of this.lids) bone.quaternion.copy(rest).multiply(q1.setFromAxisAngle(Z, -shut * 0.42 * sign));
  }

  /** Two-bone inverse kinematics, then the wrist, then the fingers, all blended by the grip's weight. */
  /** Both halves of the sleeve lengthen together, by no more than it takes to get there. */
  private stretch(side: string, upper: Bone, fore: Bone, hand: Bone, hold: Grip): void {
    const base = (bone: Bone, name: string): Vector3 => { let at = this.limbs.get(side + name); if (!at) this.limbs.set(side + name, at = bone.position.clone()); return at; }, lower = base(fore, 'fore'), end = base(hand, 'hand');
    const far = upper.getWorldPosition(v1).distanceTo(hold.at) / ((lower.length() + end.length()) * upper.getWorldScale(v2).x * 0.96), k = 1 + (clamp(far, 1, 1 + this.elastic) - 1) * hold.weight;
    fore.position.copy(lower).multiplyScalar(k); hand.position.copy(end).multiplyScalar(k); upper.updateWorldMatrix(false, true);
  }
  private place(side: 'L' | 'R', hold: Grip): void {
    const upper = this.bones.get(`${side}_UpperArm`), fore = this.bones.get(`${side}_Forearm`), hand = this.bones.get(`${side}_Hand`); if (!upper || !fore || !hand) return;
    if (this.elastic > 0) this.stretch(side, upper, fore, hand, hold);
    const w = hold.weight, from = hand.getWorldQuaternion(new Quaternion()), wrist = hand.getWorldPosition(new Vector3()), shoulder = upper.getWorldPosition(v1.clone()), elbow = fore.getWorldPosition(v2.clone()), a = shoulder.distanceTo(elbow), b = elbow.distanceTo(wrist);
    const goal = wrist.clone().lerp(hold.at, w), line = goal.clone().sub(shoulder), reach = clamp(line.length(), Math.abs(a - b) + 0.01, (a + b) * 0.995); line.normalize();
    // Keep the elbow on the side the performance has it, nudged down and out.
    const bend = elbow.clone().sub(shoulder); bend.addScaledVector(line, -bend.dot(line)); bend.normalize().lerp(hold.elbow ?? v3.set(0, -1, 0), 0.35 * w); bend.addScaledVector(line, -bend.dot(line)).normalize();
    const along = (a * a + reach * reach - b * b) / (2 * reach), out = Math.sqrt(Math.max(0, a * a - along * along)), newElbow = shoulder.clone().addScaledVector(line, along).addScaledVector(bend, out);
    this.aim(upper, shoulder, elbow, newElbow); fore.getWorldPosition(v1); hand.getWorldPosition(v2); this.aim(fore, v1, v2, shoulder.clone().addScaledVector(line, reach));
    const x = v3.copy(hold.along).normalize(), y = v4.copy(hold.palm).addScaledVector(x, -hold.palm.dot(x)).normalize(), z = v5.crossVectors(x, y); q2.setFromRotationMatrix(m1.makeBasis(x, y, z));
    this.setWorld(hand, from.slerp(q2, w));
    for (let finger = 0; finger < 5; finger++) {
      const curl = hold.curl[finger]!;
      ['', '1', '2'].forEach((joint, index) => {
        const bone = this.bones.get(`${side}_Finger${finger}${joint}`); if (!bone) return;
        if (index === 0) { if (finger > 0) { q1.setFromAxisAngle(v1.set(0, 1, 0), (side === 'L' ? 1 : -1) * (finger - 2.4) * 0.07 * (1 - curl)).multiply(q2.setFromAxisAngle(Z, curl * 1.35)); bone.quaternion.slerp(q1, w); } else { q1.copy(bone.quaternion).multiply(q2.setFromAxisAngle(Z, (curl - 0.25) * 0.5)); bone.quaternion.slerp(q1, w); } }
        else bone.quaternion.slerp(q1.setFromAxisAngle(Z, curl * (finger === 0 ? 0.9 : index === 1 ? 1.5 : 1.0)), w);
      });
    }
    hand.updateWorldMatrix(false, true);
    const thumb = hold.thumb && this.bones.get(`${side}_Finger0`), firm = (hold.press ?? 0) * w, tip = thumb && this.bones.get(`${side}_Finger02`);
    if (thumb && tip && firm > 0.01) { const root = thumb.getWorldPosition(v1.clone()), end = tip.getWorldPosition(v2.clone()); this.aim(thumb, root, end, end.clone().lerp(hold.thumb!, firm)); }
  }
  /** Swing a bone at `pivot` so that what was at `was` ends up in the direction of `now`. */
  private aim(bone: Bone, pivot: Vector3, was: Vector3, now: Vector3): void {
    const a = was.clone().sub(pivot).normalize(), b = now.clone().sub(pivot).normalize(); const swing = new Quaternion().setFromUnitVectors(a, b); swing.multiply(bone.getWorldQuaternion(q3)); this.setWorld(bone, swing);
  }
  headAt(into = new Vector3()): Vector3 { return this.bones.get('Head')?.getWorldPosition(into) ?? into; }
}
