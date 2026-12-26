import { Bone, Group, Matrix4, Quaternion, SkinnedMesh, Vector3, type Object3D } from 'three';
import type { Clip, PeopleManifest } from './motion';
import { Performer } from './motion';

/** 0 to 1 and no further, without corners. */
const smoothing = (t: number): number => { const x = Math.min(1, Math.max(0, t)); return x * x * (3 - 2 * x); };
const clamp = (value: number, low: number, high: number): number => Math.min(high, Math.max(low, value));
const v1 = new Vector3(), v2 = new Vector3(), v3 = new Vector3(), v4 = new Vector3(), v5 = new Vector3(), q1 = new Quaternion(), q2 = new Quaternion(), q3 = new Quaternion(), m1 = new Matrix4();
/** How a bow is shared from the hips up: anybody leaning over a table folds at the hips first. */
const SPINE = [['Pelvis', 0.5], ['Spine', 0.2], ['Spine1', 0.16], ['Spine2', 0.14]] as const, SHOULDERS = ['L_Clavicle', 'R_Clavicle'] as const, THIGHS = ['L_Thigh', 'R_Thigh'] as const;
const Z = new Vector3(0, 0, 1), UP = new Vector3(0, 1, 0), DOWN = new Vector3(0, -1, 0);

/** Where a hand should be. Fingers point along `along`, the palm faces `palm`; both are world directions. */
export interface Grip { at: Vector3; /** Where the hand will be in a moment, so the body can start leaning before the arm runs out. */ soon?: Vector3 | undefined; along: Vector3; palm: Vector3; /** 0 open … 1 fist, per finger from thumb to little, or per joint. */ curl: readonly number[]; weight: number; /** Which way the elbow leans. */ elbow?: Vector3; /** Metres from the wrist, along the fingers, to whatever the hand is touching. That point stays where it is when the wrist has to give. */ touch?: number; /** Something the thumb closes on. */ thumb?: Vector3 | undefined; /** How firmly it does, 0–1. */ press?: number; /** Every joint as it is now, on its way to `curl`. */ fingers: number[] }
export const grip = (): Grip => ({ at: new Vector3(), along: new Vector3(0, 0, 1), palm: new Vector3(0, -1, 0), curl: HANDS.rest, weight: 0, fingers: shaped(HANDS.rest) });
/**
 * How far a wrist goes, in radians: comfortably, and at the very most. A hand bent back past
 * its forearm, or sideways out of line with it, is the first thing that looks wrong on a person.
 */
export const WRIST = { back: [0.42, 0.72], in: [0.45, 0.8], side: [0.16, 0.36] } as const;
/** Up to `easy` as asked, then less and less, never past `most`. */
export const give = (angle: number, easy: number, most: number): number => (angle <= easy ? angle : easy + (most - easy) * (1 - Math.exp((easy - angle) / (most - easy))));
/** The same forearm, seen from a hand (fingers +x, palm +y), after the wrist has been kept to what one can do. */
export function eased(forearm: Vector3, into = new Vector3()): Vector3 {
  const bent = Math.acos(clamp(forearm.x, -1, 1)), across = Math.hypot(forearm.y, forearm.z); if (across < 1e-5) return into.copy(forearm.x > 0 ? forearm : into.set(1, 0, 0));
  // Between bending and tilting the limit runs round an ellipse, so nothing jumps on the way from one to the other.
  const y = forearm.y / across, z = forearm.z / across, bend = y > 0 ? WRIST.back : WRIST.in, limit = (which: 0 | 1): number => 1 / Math.hypot(y / bend[which], z / WRIST.side[which]), held = give(bent, limit(0), limit(1));
  return into.set(Math.cos(held), Math.sin(held) * y, Math.sin(held) * z);
}
/**
 * Finger shapes, thumb first: one number for each finger, or three, joint by joint from the
 * knuckle, for a hand that is closed round something.
 */
export const HANDS = {
  rest: [0.25, 0.22, 0.28, 0.34, 0.4], flat: [0.05, 0.02, 0.02, 0.03, 0.06], pinch: [0.62, 0.62, 0.66, 0.7, 0.78], push: [0.2, 0.16, 0.14, 0.18, 0.26], cup: [0.36, 0.4, 0.42, 0.44, 0.48], hold: [0.7, 0.46, 0.5, 0.55, 0.62], tap: [0.4, 0.12, 0.2, 0.62, 0.72], cards: [0.12, 0.08, 0.1, 0.14, 0.2], fist: [0.8, 0.95, 0.98, 0.98, 0.95], /** Under a pack that lies on the palm: the fingers straight beneath it and turned up in front of its end, the thumb along its side. */ deck: [0.5, 0.3, 0.3, 0.04, 0.05, 0.6, 0.03, 0.03, 0.5, 0.02, 0.03, 0.3, -0.04, 0, 0], /** Fingertips on the top card, sliding it off. */ slide: [0.3, 0.2, 0.2, 0.14, 0.2, 0.1, 0.14, 0.2, 0.1, 0.18, 0.22, 0.12, 0.22, 0.26, 0.14], /** Cards held with the fingers straight along the top and the thumb under them. */ throw: [0.3, 0.1, 0.1, 0.04, 0.06, 0.04, 0.05, 0.08, 0.05, 0, 0.06, 0.04, -0.12, 0.05, 0.04],
} as const satisfies Record<string, readonly number[]>;
/** The same shape with a number for every joint. */
export const shaped = (curl: readonly number[]): number[] => (curl.length === 15 ? [...curl] : curl.flatMap((bent) => [bent, bent, bent]));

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
  /** How much longer the arms may grow when bowing is not enough: a shoulder rolling forward for everyone else, and most of the reach for your own arms, whose shoulders must stay behind your eyes. */
  elastic = 0.12;
  private readonly limbs = new Map<string, Vector3>();
  private readonly bow = { at: 0, speed: 0 };
  private readonly swing = { at: 0, speed: 0 };
  /** How far the shoulders turn to bring a reaching hand forward, at the furthest they bend. */
  twist = 0.55;
  /** The furthest they will bend to reach something. */
  stoop = 0.75;
  /** Walk on the spot: the path moves the person, not the captured hips. */
  inPlace = false;
  /** Extra seat height, and how standing poses scale to this person's legs. */
  lift = 0;
  legs = 1;
  /** Height of whatever solid thing is under a point, for that hand. Hands and forearms are kept above it, whatever moves them. */
  floor: ((x: number, z: number, side: 'L' | 'R') => number) | undefined;
  private readonly raised = { L: 0, R: 0 };
  /** Eased in as somebody sits down; 1 at once for people who were already here. */
  care = 0;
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
    for (const name of SHOULDERS) { const bone = this.bones.get(name); if (bone) bone.position.copy(this.seat('', bone)); }
    this.root.updateWorldMatrix(true, true);
    const need = this.strain(), most = Math.max(need.L, need.R); this.ease(this.bow, this.lean + most * this.stoop, dt); this.ease(this.swing, (need.R - need.L) * this.twist, dt);
    if (Math.abs(this.bow.at) > 0.002 || Math.abs(this.swing.at) > 0.002) {
      // The legs stay as they were.
      const legs = THIGHS.map((name) => this.bones.get(name)), still = legs.map((leg) => leg?.getWorldQuaternion(new Quaternion()));
      for (const [name, share] of SPINE) { const bone = this.bones.get(name); if (bone) this.turn(bone, this.swing.at * share, -this.bow.at * share); }
      legs.forEach((leg, index) => { if (leg) this.setWorld(leg, still[index]!); });
    }
    this.look(dt); this.blinking(dt);
    this.care = clamp(this.care + (this.floor ? dt : -dt) * 2.5, 0, 1);
    for (const [side, hold] of [['L', this.left], ['R', this.right]] as const) {
      const k = 1 - Math.exp(-15 * dt); const { curl, fingers } = hold, each = curl.length === 15; for (let joint = 0; joint < 15; joint++) { const goal = curl[each ? joint : Math.floor(joint / 3)]!; fingers[joint] = hold.weight > 0.001 ? fingers[joint]! + (goal - fingers[joint]!) * k : goal; }
      if (hold.weight > 0.001) this.place(side, hold);
      if (this.floor && this.care > 0) this.keepAbove(side, dt); else this.raised[side] = 0;
    }
  }

  /** How much of their bow and turn each hand needs, 0 to 1, to get where it is going with something left in the elbow. */
  private strain(): { L: number; R: number } {
    const need = { L: 0, R: 0 }, spine = SPINE.map(([name]) => this.bones.get(name)?.getWorldPosition(new Vector3())), across = new Vector3(1, 0, 0).applyQuaternion(this.root.quaternion), step = new Vector3();
    for (const [side, hold] of [['L', this.left], ['R', this.right]] as const) {
      const upper = this.bones.get(`${side}_UpperArm`), fore = this.bones.get(`${side}_Forearm`), hand = this.bones.get(`${side}_Hand`); if (hold.weight < 0.05 || !upper || !fore || !hand) continue;
      const shoulder = upper.getWorldPosition(new Vector3()), long = this.span(side, upper, fore, hand) * 0.95, yaw = this.twist * (side === 'R' ? 1 : -1);
      const short = (k: number): number => {
        const at = shoulder.clone(), joints = spine.map((joint) => joint?.clone());
        SPINE.forEach(([, share], index) => { const pivot = joints[index]; if (!pivot) return; for (const point of [...joints.slice(index + 1), at]) if (point) { step.subVectors(point, pivot).applyAxisAngle(across, (this.lean + k * this.stoop) * share).applyAxisAngle(UP, k * yaw * share); point.copy(pivot).add(step); } });
        return Math.max(at.distanceTo(hold.at), hold.soon ? at.distanceTo(hold.soon) : 0) - long;
      };
      if (short(0) <= 0) continue; let low = 0, high = 1; if (short(1) <= 0) for (let i = 0; i < 8; i++) { const middle = (low + high) / 2; if (short(middle) <= 0) high = middle; else low = middle; }
      need[side] = high * Math.min(1, hold.weight * 3);
    }
    return need;
  }
  /** Towards `goal` without a jolt at either end, the same at any frame rate. */
  private ease(value: { at: number; speed: number }, goal: number, dt: number): void { const w = 12, k = Math.exp(-w * dt), off = value.at - goal, push = (value.speed + w * off) * dt; value.speed = (value.speed - w * push) * k; value.at = goal + (off + push) * k; }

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
    if (Math.abs(this.lookYaw) + Math.abs(this.lookPitch) > 1e-4) {
      // In these skeletons the shoulders hang from the neck: left alone, both arms would swing round with a turned head.
      const shoulders = SHOULDERS.flatMap((name) => { const bone = this.bones.get(name); return bone ? [{ bone, at: bone.getWorldPosition(new Vector3()), way: bone.getWorldQuaternion(new Quaternion()) }] : []; });
      for (const [bone, share] of [[neck, 0.42], [head, 0.58]] as const) this.turn(bone, this.lookYaw * share, this.lookPitch * share);
      for (const { bone, at, way } of shoulders) { bone.position.copy(bone.parent!.worldToLocal(at)); this.setWorld(bone, way); }
    }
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

  /** Where a bone sits on its parent before any stretching. */
  private seat(side: string, bone: Bone): Vector3 { const key = side + bone.name; let at = this.limbs.get(key); if (!at) this.limbs.set(key, at = bone.position.clone()); return at; }
  /** Shoulder to wrist with the arm straight, in metres, before any stretching. */
  private span(side: string, upper: Bone, fore: Bone, hand: Bone): number { return (this.seat(side, fore).length() + this.seat(side, hand).length()) * upper.getWorldScale(v2).x; }
  /** Both halves of the sleeve lengthen together, by no more than it takes to get there. */
  private stretch(side: string, upper: Bone, fore: Bone, hand: Bone, hold: Grip): void {
    const far = upper.getWorldPosition(v1).distanceTo(hold.at) / (this.span(side, upper, fore, hand) * 0.96), k = 1 + (clamp(far, 1, 1 + this.elastic) - 1) * hold.weight;
    fore.position.copy(this.seat(side, fore)).multiplyScalar(k); hand.position.copy(this.seat(side, hand)).multiplyScalar(k); upper.updateWorldMatrix(false, true);
  }
  /** Two-bone inverse kinematics, then the wrist, then the fingers, all blended by the grip's weight. */
  private place(side: 'L' | 'R', hold: Grip): void {
    const upper = this.bones.get(`${side}_UpperArm`), fore = this.bones.get(`${side}_Forearm`), hand = this.bones.get(`${side}_Hand`); if (!upper || !fore || !hand) return;
    if (this.elastic > 0) this.stretch(side, upper, fore, hand, hold);
    const w = hold.weight, from = hand.getWorldQuaternion(new Quaternion()), start = hand.getWorldPosition(new Vector3()), touch = hold.touch ?? 0, goal = new Vector3(), at = hold.at.clone();
    const x = v3.copy(hold.along).normalize(), y = v4.copy(hold.palm).addScaledVector(x, -hold.palm.dot(x)).normalize(), z = v5.crossVectors(x, y), wanted = new Quaternion().setFromRotationMatrix(m1.makeBasis(x, y, z)), turned = wanted.clone(), point = hold.along.clone().normalize().multiplyScalar(touch).add(hold.at);
    // The arm and the wrist settle it between them: what the wrist will not do, the arm makes up for, and the fingertips stay put.
    for (let round = 0; round < (touch ? 3 : 1); round++) {
      this.arm(upper, fore, hand, goal.lerpVectors(start, at, w), hold.elbow, 0.35 * w, 0);
      const line = hand.getWorldPosition(new Vector3()).sub(fore.getWorldPosition(v1)).normalize().applyQuaternion(q1.copy(wanted).invert());
      turned.copy(wanted).multiply(q1.setFromUnitVectors(eased(line, v2), line)); if (touch) at.copy(point).addScaledVector(v1.set(1, 0, 0).applyQuaternion(turned), -touch);
    }
    from.slerp(turned, w);
    // Halfway between the performance and the gesture can be somewhere neither would go: the same limits hold there.
    if (w < 0.999) { const line = hand.getWorldPosition(new Vector3()).sub(fore.getWorldPosition(v1)).normalize().applyQuaternion(q1.copy(from).invert()); turned.copy(from).multiply(q1.setFromUnitVectors(eased(line, v2), line)); from.slerp(turned, Math.min(1, w * 3)); }
    this.roll(side, fore, from, w); this.setWorld(hand, from);
    for (let finger = 0; finger < 5; finger++) {
      ['', '1', '2'].forEach((joint, index) => {
        const bone = this.bones.get(`${side}_Finger${finger}${joint}`), curl = hold.fingers[finger * 3 + index]!; if (!bone) return;
        if (index === 0) { if (finger > 0) { q1.setFromAxisAngle(v1.set(0, 1, 0), (side === 'L' ? 1 : -1) * (finger - 2.4) * 0.07 * (1 - curl)).multiply(q2.setFromAxisAngle(Z, curl * 1.35)); bone.quaternion.slerp(q1, w); } else { q1.copy(bone.quaternion).multiply(q2.setFromAxisAngle(Z, (curl - 0.25) * 0.5)); bone.quaternion.slerp(q1, w); } }
        else bone.quaternion.slerp(q1.setFromAxisAngle(Z, curl * (finger === 0 ? 0.9 : index === 1 ? 1.5 : 1.0)), w);
      });
    }
    hand.updateWorldMatrix(false, true);
    const thumb = hold.thumb && this.bones.get(`${side}_Finger0`), firm = (hold.press ?? 0) * w, tip = thumb && this.bones.get(`${side}_Finger02`);
    if (thumb && tip && firm > 0.01) { const root = thumb.getWorldPosition(v1.clone()), end = tip.getWorldPosition(v2.clone()); this.aim(thumb, root, end, end.clone().lerp(hold.thumb!, firm)); }
  }
  /** Turning a palm over is done by the forearm, not at the cuff: the sleeve takes most of it. */
  private roll(side: 'L' | 'R', fore: Bone, hand: Quaternion, weight: number): void {
    // Measured from how the models were made: thumb up, a quarter turn from the bone's own zero.
    q1.copy(fore.getWorldQuaternion(q3)).invert().multiply(hand); let twist = 2 * Math.atan2(q1.x, q1.w) + (side === 'L' ? 1 : -1) * Math.PI / 2; twist = Math.atan2(Math.sin(twist), Math.cos(twist));
    fore.quaternion.multiply(q2.setFromAxisAngle(v1.set(1, 0, 0), twist * 0.6 * weight)); fore.updateWorldMatrix(false, true);
  }
  /** Bend an arm so the wrist arrives at `goal`, the elbow staying on the side it already has, turned by `pull` towards `elbow` and then at least `raise` higher if it can be. */
  private arm(upper: Bone, fore: Bone, hand: Bone, goal: Vector3, towards: Vector3 | undefined, pull: number, raise: number): void {
    const shoulder = upper.getWorldPosition(new Vector3()), elbow = fore.getWorldPosition(new Vector3()), wrist = hand.getWorldPosition(new Vector3()), a = shoulder.distanceTo(elbow), b = elbow.distanceTo(wrist);
    const line = goal.clone().sub(shoulder), reach = clamp(line.length(), Math.abs(a - b) + 0.01, (a + b) * 0.995); line.normalize();
    // Keep the elbow on the side the performance has it, nudged down and out.
    const bend = elbow.clone().sub(shoulder); bend.addScaledVector(line, -bend.dot(line)); bend.normalize(); if (pull > 0) bend.lerp(towards ?? DOWN, pull); bend.addScaledVector(line, -bend.dot(line)).normalize();
    const along = (a * a + reach * reach - b * b) / (2 * reach), out = Math.sqrt(Math.max(0, a * a - along * along));
    if (raise > 0 && out > 1e-3) {
      // The elbow can only go round the line from shoulder to wrist: turn it no further than it takes.
      const side = new Vector3().crossVectors(line, bend), high = Math.hypot(bend.y, side.y), top = Math.atan2(side.y, bend.y), want = clamp((bend.y * out + raise) / Math.max(1e-6, out * high), -1, 1), swing = top - Math.sign(top) * Math.acos(want);
      if (Math.sign(swing) === Math.sign(top)) bend.multiplyScalar(Math.cos(swing)).addScaledVector(side, Math.sin(swing));
    }
    const at = shoulder.clone().addScaledVector(line, along).addScaledVector(bend, out);
    this.aim(upper, shoulder, elbow, at); fore.getWorldPosition(v1); hand.getWorldPosition(v2); this.aim(fore, v1, v2, shoulder.clone().addScaledVector(line, reach));
  }

  /**
   * Nothing a hand does may take it through the table, neither a captured performance made at
   * somebody else's desk nor a gesture on its way somewhere. The palm is lifted onto the
   * surface, fingers that would still go in are tipped up along it, and the elbow rises if
   * the sleeve would cut through the rail.
   */
  private keepAbove(side: 'L' | 'R', dt: number): void {
    const { floor, care } = this, upper = this.bones.get(`${side}_UpperArm`), fore = this.bones.get(`${side}_Forearm`), hand = this.bones.get(`${side}_Hand`); if (!floor || !upper || !fore || !hand) return;
    const wrist = hand.getWorldPosition(new Vector3()), deep = (at: Vector3, thick: number): number => floor(at.x, at.z, side) + thick - at.y;
    // The palm: the cuff, the wrist, each knuckle, and half way between.
    let lift = Math.max(0, deep(wrist, 0.027), deep(fore.getWorldPosition(v1).lerp(wrist, 0.86), 0.034)); for (const name of ['Finger1', 'Finger2', 'Finger3', 'Finger4']) { const knuckle = this.bones.get(`${side}_${name}`); if (knuckle) lift = Math.max(lift, deep(knuckle.getWorldPosition(v1), 0.013), deep(v1.lerp(wrist, 0.5), 0.03)); } const mound = this.bones.get(`${side}_Finger0`); if (mound) lift = Math.max(lift, deep(mound.getWorldPosition(v1), 0.022));
    // Fingertips: the last bone starts at the last joint, so look a little further on.
    let tip = 0; const tips: { deep: number; far: number }[] = [], ahead = v4.set(1, 0, 0).applyQuaternion(hand.getWorldQuaternion(q1)).setY(0).normalize().clone();
    for (let finger = 0; finger < 5; finger++) {
      const end = this.bones.get(`${side}_Finger${finger}2`), before = this.bones.get(`${side}_Finger${finger}1`); if (!end || !before) continue;
      before.getWorldPosition(v1); end.getWorldPosition(v2); v3.copy(v2).addScaledVector(v4.copy(v2).sub(v1), 0.85); for (const at of [v2, v3]) tips.push({ deep: deep(at, finger ? 0.0085 : 0.011), far: (at.x - wrist.x) * ahead.x + (at.z - wrist.z) * ahead.z });
    }
    for (const { deep: more, far } of tips) if (more > lift) tip = Math.max(tip, Math.atan2(more - lift, Math.max(0.05, far)));
    if (tip > 0.5) { tip = 0.5; for (const { deep: more, far } of tips) lift = Math.max(lift, more - Math.tan(tip) * far); }
    // Up at once, down no faster than a hand would settle.
    this.raised[side] = lift = Math.max(lift, this.raised[side] * Math.exp(-9 * dt) - dt * 0.3); lift *= care; tip *= care;
    // Along the sleeve, nearer the elbow a rise at the elbow helps more.
    const elbow = fore.getWorldPosition(v1); let raise = 0; for (const s of [0.3, 0.5, 0.7, 0.86]) { v2.lerpVectors(elbow, wrist, s); raise = Math.max(raise, (deep(v2, 0.044 - s * 0.012) - lift * s) / (1 - s)); } raise = Math.min(0.3, raise * care);
    if (lift < 1e-4 && tip < 1e-4 && raise < 1e-3) return;
    const turned = hand.getWorldQuaternion(new Quaternion()); if (lift > 1e-4 || raise > 1e-3) { wrist.y += lift; this.arm(upper, fore, hand, wrist, undefined, 0, Math.max(0, raise)); }
    if (tip > 1e-4) { v1.set(1, 0, 0).applyQuaternion(turned); v2.crossVectors(v1, UP).normalize(); turned.premultiply(q2.setFromAxisAngle(v2, tip)); }
    // A raised elbow comes at the hand from another side: the hand turns after it over the cloth, no higher and no lower, before the wrist looks broken.
    const weight = (side === 'L' ? this.left : this.right).weight;
    if (raise > 1e-3 && weight > 0.02) {
      fore.getWorldPosition(v1); hand.getWorldPosition(v2).sub(v1); v3.set(1, 0, 0).applyQuaternion(turned); const flat = Math.min(Math.hypot(v2.x, v2.z), Math.hypot(v3.x, v3.z) * 0.3), off = Math.atan2(v3.x * v2.z - v3.z * v2.x, v3.x * v2.x + v3.z * v2.z), over = Math.abs(off) - give(Math.abs(off), 0.3, 0.55);
      turned.premultiply(q2.setFromAxisAngle(UP, -Math.sign(off) * over * weight * smoothing(flat / 0.08)));
    }
    this.setWorld(hand, turned);
  }
  /** Swing a bone at `pivot` so that what was at `was` ends up in the direction of `now`. */
  private aim(bone: Bone, pivot: Vector3, was: Vector3, now: Vector3): void {
    const a = was.clone().sub(pivot).normalize(), b = now.clone().sub(pivot).normalize(); const swing = new Quaternion().setFromUnitVectors(a, b); swing.multiply(bone.getWorldQuaternion(q3)); this.setWorld(bone, swing);
  }
  headAt(into = new Vector3()): Vector3 { return this.bones.get('Head')?.getWorldPosition(into) ?? into; }
}
