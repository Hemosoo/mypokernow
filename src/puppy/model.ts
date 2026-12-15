import type { CompanionKind, CompanionSettings } from '../types';
import { COATS, COLLARS } from './coats';
import type { PuppyPose } from './pose';
import { CapsuleGeometry, CircleGeometry, Group, SphereGeometry, TorusGeometry, type Mesh, type Object3D } from 'three';
import { Bag, LINE, arc, contactShadow, ink, joint, lightness, outliner, painted, put, stick, stroke, toon, torso, type V3 } from './sticker';

/**
 * The table puppy, drawn as a kawaii sticker in 3D (see sticker.ts): flat fills, a
 * brown outline, long darker floppy ears, a cream muzzle, bib and mittens, small
 * dark eyes with one highlight, little brows, hatched blush and an open smile.
 * Every part hangs on a joint hierarchy, so animation is a matter of rotating
 * joints: no external model or texture files, nothing to license.
 *
 * Model space: +z is forward (the face), +y is up, the floor is y = 0. Standing,
 * the puppy is about 1.3 units tall to the top of its head.
 */
export interface Leg { hip: Group; knee: Group; paw: Group }
export interface PuppyRig {
  /** Which character this is: the brain and the pose solver read a few proportions from it. */
  kind: CompanionKind;
  /** Height of the hips above the floor when standing, in model units. */
  bodyY: number;
  /** Standing height to the top of the head, in model units. */
  height: number;
  root: Group;
  /** Hips pivot: bob, squash, lean, sit. */
  body: Group;
  neck: Group;
  head: Group;
  jaw: Group;
  tongue: Mesh;
  eyes: Group[];
  /** Closed-eye curves shown instead of the eyes when fully asleep. */
  lids?: Object3D[];
  ears: Group[];
  tail: Group[];
  legs: { fl: Leg; fr: Leg; bl: Leg; br: Leg };
  shadow: Mesh;
  /** Joints the brain reads world positions from. */
  sockets: { nose: Object3D; mouth: Object3D; pawL: Object3D; pawR: Object3D };
  /** Drawn faces that change shape with the pose (a smile that opens), applied after the joints. */
  face?(pose: PuppyPose): void;
  /** The outline's width: the drawing buffer's height and the line's width, both in drawing-buffer pixels. */
  lines?(height: number, px: number): void;
  /** Recolour the coat, eyes and collar in place from the companion settings; no geometry is rebuilt. */
  paint(settings: CompanionSettings): void;
  dispose(): void;
}

const FACE = { blush: '#f08a78', tongue: '#f29b8c', shine: '#fff6df' };

/** The live puppy's skeleton: hips at 0.44, hip→knee 0.16, knee→paw 0.135, a five-joint tail. */
function skeleton(root: Group) {
  const body = joint(root, 0, 0.44, 0);
  const leg = (x: number, y: number, z: number, front: boolean): Leg => {
    const hip = joint(body, x, y, z);
    const knee = joint(hip, 0, -0.16, front ? 0.005 : -0.01);
    const paw = joint(knee, 0, -0.135, 0.025);
    return { hip, knee, paw };
  };
  const legs = { fl: leg(-0.15, -0.07, 0.2, true), fr: leg(0.15, -0.07, 0.2, true), bl: leg(-0.155, -0.06, -0.21, false), br: leg(0.155, -0.06, -0.21, false) };
  const tail: Group[] = [];
  let parent: Object3D = joint(body, 0, 0.12, -0.42);
  for (let i = 0; i < 5; i++) { const segment = joint(parent, 0, i ? 0.06 : 0, i ? -0.012 : 0); tail.push(segment); parent = segment; }
  const neck = joint(body, 0, 0.17, 0.26);
  const head = joint(neck, 0, 0.27, 0.06);
  const jaw = joint(head, 0, -0.15, 0.24);
  const eyes = [-1, 1].map((side) => joint(head, side * 0.125, 0, 0));
  const ears = [-1, 1].map((side) => joint(head, side * 0.26, 0.17, -0.02));
  return { body, legs, tail, neck, head, jaw, eyes, ears };
}

export function buildPuppy(): PuppyRig {
  const bag = new Bag();
  const { part, lines } = outliner(bag);
  const golden = COATS.golden;
  const fur = toon(bag, golden.fur), cream = toon(bag, golden.cream, 0.9), earFur = toon(bag, golden.ear, 0.8), collar = toon(bag, COLLARS.ruby);
  const coat = painted(bag, golden.fur, golden.cream);
  const dark = ink(bag, LINE), shine = ink(bag, FACE.shine, 3), blush = ink(bag, FACE.blush), tongueInk = ink(bag, FACE.tongue, 3), ring = ink(bag, golden.cream, 0);
  const sphere = bag.geo(new SphereGeometry(1, 26, 18));
  const root = new Group();
  root.name = 'puppy';
  const { body, legs, tail, neck, head, jaw, eyes, ears } = skeleton(root);

  // One soft body: a rounded chest, fuller haunches, a cream bib and belly painted on.
  part(body, torso(bag, 0.25, 0.3, { haunch: 0.16, chest: 0.12, bib: 0.62 }), coat, [0, 0.04, -0.03], [0, 0, 0], [1, 1, 0.95]);

  // Round legs ending in cream mittens with two toe lines.
  const thigh = bag.geo(new CapsuleGeometry(0.078, 0.11, 6, 16)), hindThigh = bag.geo(new CapsuleGeometry(0.09, 0.1, 6, 16));
  const shin = bag.geo(new CapsuleGeometry(0.068, 0.08, 6, 16)), toe = stroke(bag, 0.006, 0.03);
  for (const [key, leg] of Object.entries(legs)) {
    part(leg.hip, key.startsWith('b') ? hindThigh : thigh, fur, [0, -0.075, 0]);
    part(leg.knee, shin, fur, [0, -0.05, 0]);
    const mitten: [V3, V3] = [[0, -0.005, 0.02], [0.085, 0.06, 0.105]];
    part(leg.paw, sphere, cream, mitten[0], [0, 0, 0], mitten[1]);
    for (const x of [-0.022, 0.022]) stick(leg.paw, toe, dark, ...mitten, x, 0, 0.002);
  }

  // A darker tail curving up.
  tail.forEach((segment, i) => part(segment, bag.geo(new CapsuleGeometry(0.058 - i * 0.006, 0.05, 6, 14)), earFur, [0, 0.035, 0]));
  // A slim collar.
  part(neck, bag.geo(new TorusGeometry(0.165, 0.026, 10, 32)), collar, [0, 0.03, 0], [Math.PI / 2 - 0.35, 0, 0], 1, 'thin');

  // The big round head and its cream muzzle; the face is drawn on.
  const HEAD: [V3, V3] = [[0, 0, 0], [0.36, 0.33, 0.33]], MUZZLE: [V3, V3] = [[0, -0.12, 0.21], [0.19, 0.14, 0.14]];
  part(head, sphere, fur, HEAD[0], [0, 0, 0], HEAD[1]);
  part(head, sphere, cream, MUZZLE[0], [0, 0, 0], MUZZLE[1], 'none');
  stick(head, sphere, dark, ...MUZZLE, 0, -0.07, 0, 0, [0.055, 0.04, 0.03]); // nose
  stick(head, stroke(bag, 0.008, 0.02), dark, ...MUZZLE, 0, -0.105, 0.002);
  // The open smile: a dark D with a pink tongue lying on it, and upturned corners.
  const lips = stick(head, bag.geo(new CircleGeometry(0.06, 24, Math.PI, Math.PI)), dark, ...MUZZLE, 0, -0.125, 0.003, 0, [1, 0.95, 1]);
  const tongue = put(lips, bag.geo(new CircleGeometry(0.036, 20, Math.PI, Math.PI)), tongueInk, [0, -0.026, 0.0015], [0, 0, 0], [1, 0.85, 1]);
  const tongueAt = tongue.position.clone();
  for (const side of [-1, 1]) stick(head, arc(bag, 0.016, Math.PI * 0.7, 0.007), dark, ...MUZZLE, side * 0.07, -0.118, 0.003, side * 0.9);
  // Eyes: dark with one highlight (and a cream rim on a dark coat); asleep, two downward arcs.
  const eyeShape = bag.geo(new SphereGeometry(1, 20, 14));
  const rims: Mesh[] = [];
  eyes.forEach((eye, i) => {
    const side = i ? 1 : -1, centre: V3 = [-side * 0.125, 0, 0];
    stick(eye, eyeShape, dark, centre, HEAD[1], 0, 0, 0, 0, [0.058, 0.066, 0.022]);
    stick(eye, eyeShape, shine, centre, HEAD[1], 0.017, 0.026, 0.014, 0, [0.017, 0.019, 0.008]);
    rims.push(stick(eye, eyeShape, ring, centre, HEAD[1], 0, 0, -0.004, 0, [0.07, 0.078, 0.02]));
  });
  const lids = [-1, 1].map((side) => { const lid = stick(head, arc(bag, 0.04, Math.PI * 0.8, 0.011), dark, ...HEAD, side * 0.125, -0.005, 0.006, Math.PI); lid.visible = false; return lid; });
  for (const side of [-1, 1]) stick(head, arc(bag, 0.032, Math.PI * 0.55, 0.009), dark, ...HEAD, side * 0.13, 0.1, 0.004, Math.PI, [1, 0.75, 1]);
  const hatch = stroke(bag, 0.009, 0.034);
  for (const side of [-1, 1]) for (const k of [-1, 0, 1]) stick(head, hatch, blush, ...HEAD, side * (0.225 + k * 0.026), -0.085, 0.004, side * 0.45);
  // Long floppy ears hang beside the cheeks.
  ears.forEach((ear, i) => {
    const side = i ? 1 : -1;
    part(ear, sphere, earFur, [side * 0.05, -0.17, 0.02], [0.08, 0, side * 0.3], [0.085, 0.24, 0.14]);
  });

  const shadow = contactShadow(bag, root, 1.25, 1.25);
  const sockets = {
    nose: joint(head, 0, -0.06, 0.39), mouth: joint(jaw, 0, -0.01, 0.12),
    pawL: joint(legs.fl.paw, 0, -0.05, 0.08), pawR: joint(legs.fr.paw, 0, -0.05, 0.08),
  };
  return {
    kind: 'puppy', bodyY: 0.44, height: 1.32,
    root, body, neck, head, jaw, tongue, eyes, lids, ears, tail, legs, shadow, sockets,
    // A drawn smile opens by growing; it is a little open at rest.
    face(pose) {
      const open = 0.8 + pose.mouth * 0.5;
      lips.scale.set(1 + pose.mouth * 0.15, 0.95 * open, 1);
      tongue.visible = true; tongue.position.copy(tongueAt); tongue.scale.set(0.9, 0.7 + pose.tongue * 0.35, 1);
    },
    lines,
    paint(settings) {
      const colors = COATS[settings.coat ?? 'golden'] ?? COATS.golden;
      fur.uniforms.color.value.set(colors.fur); coat.uniforms.color.value.set(colors.fur);
      cream.uniforms.color.value.set(colors.cream); coat.uniforms.second.value.set(colors.cream); ring.uniforms.color.value.set(colors.cream);
      earFur.uniforms.color.value.set(colors.ear);
      collar.uniforms.color.value.set(COLLARS[settings.collar ?? 'ruby'] ?? COLLARS.ruby);
      // On a dark coat the eyes get a cream rim, so the face still reads.
      const darkCoat = lightness(colors.fur) < 0.12;
      for (const rim of rims) rim.visible = darkCoat;
    },
    dispose() {
      root.removeFromParent();
      bag.dispose();
    },
  };
}
