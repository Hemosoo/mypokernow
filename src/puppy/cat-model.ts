import { CapsuleGeometry, ConeGeometry, Group, SphereGeometry, TorusGeometry, type Mesh, type Object3D } from 'three';
import { CAT_COATS, CAT_EYES, COLLARS } from './coats';
import type { Leg, PuppyRig } from './model';
import { Bag, LINE, arc, contactShadow, ink, joint, lightness, outliner, painted, put, stick, stroke, toon, torso, type V3 } from './sticker';

/**
 * The table cat, drawn as a kawaii sticker in 3D like the puppy (see sticker.ts), on
 * the same joint hierarchy, so the same poses, gait and contact solving drive it:
 * a big round head with pointed ears (pink inside), forehead stripes, round eyes in
 * the chosen colour, blush, whisker strokes, a pink nose over a little "ω" mouth,
 * cream mittens, and stripes painted over its back and round its tail.
 *
 * Model space: +z is forward, +y is up, the floor is y = 0. Standing, the cat is
 * about 1.2 units tall to the tips of its ears.
 */
const FACE = { pink: '#f2a5a8', blush: '#f08a78', shine: '#fff6df', pupil: '#2b1d1a', pale: '#ece2e6' };

/** The live cat's skeleton: hips at 0.34, hip→knee 0.13, knee→paw 0.10, a seven-joint tail. */
function skeleton(root: Group) {
  const body = joint(root, 0, 0.34, 0);
  const leg = (x: number, y: number, z: number, front: boolean): Leg => {
    const hip = joint(body, x, y, z);
    const knee = joint(hip, 0, -0.13, front ? 0.005 : -0.01);
    const paw = joint(knee, 0, -0.1, 0.02);
    return { hip, knee, paw };
  };
  const legs = { fl: leg(-0.11, -0.07, 0.17, true), fr: leg(0.11, -0.07, 0.17, true), bl: leg(-0.12, -0.05, -0.19, false), br: leg(0.12, -0.05, -0.19, false) };
  const tail: Group[] = [];
  let parent: Object3D = joint(body, 0, 0.1, -0.37);
  for (let i = 0; i < 7; i++) { const segment = joint(parent, 0, i ? 0.072 : 0, i ? -0.003 : 0); tail.push(segment); parent = segment; }
  const neck = joint(body, 0, 0.15, 0.25);
  const head = joint(neck, 0, 0.26, 0.05);
  const jaw = joint(head, 0, -0.13, 0.215);
  const eyes = [-1, 1].map((side) => joint(head, side * 0.11, 0, 0));
  const ears = [-1, 1].map((side) => joint(head, side * 0.18, 0.17, -0.02));
  return { body, legs, tail, neck, head, jaw, eyes, ears };
}

export function buildCat(): PuppyRig {
  const bag = new Bag();
  const { part, lines } = outliner(bag);
  const grey = CAT_COATS.grey;
  const fur = toon(bag, grey.fur), marking = toon(bag, grey.stripe ?? grey.fur), cream = toon(bag, grey.cream, 0.9), pink = toon(bag, FACE.pink, 0.9), collar = toon(bag, COLLARS.sapphire);
  const coat = painted(bag, grey.fur, grey.cream, grey.stripe);
  // Ink on the fur (whiskers, mouth, closed eyes) and on the cream (toe lines), each pale on a dark coat.
  const faceInk = ink(bag, LINE), pawInk = ink(bag, LINE), iris = ink(bag, CAT_EYES.amber.iris), pupil = ink(bag, FACE.pupil, 2), shine = ink(bag, FACE.shine, 3), blush = ink(bag, FACE.blush);
  const sphere = bag.geo(new SphereGeometry(1, 26, 18));
  const root = new Group();
  root.name = 'cat';
  const { body, legs, tail, neck, head, jaw, eyes, ears } = skeleton(root);

  // One soft body with a cream bib and belly, and tabby stripes over the back.
  part(body, torso(bag, 0.205, 0.26, { haunch: 0.16, chest: 0.1, bib: 0.55, stripes: [0.12, -0.18, -0.46, -0.72] }), coat, [0, 0.04, -0.03]);

  const thigh = bag.geo(new CapsuleGeometry(0.062, 0.08, 6, 16)), hindThigh = bag.geo(new CapsuleGeometry(0.074, 0.07, 6, 16));
  const shin = bag.geo(new CapsuleGeometry(0.056, 0.05, 6, 16)), toe = stroke(bag, 0.005, 0.022);
  for (const [key, leg] of Object.entries(legs)) {
    part(leg.hip, key.startsWith('b') ? hindThigh : thigh, fur, [0, -0.06, 0]);
    part(leg.knee, shin, fur, [0, -0.04, 0]);
    const mitten: [V3, V3] = [[0, 0, 0.012], [0.072, 0.05, 0.088]];
    part(leg.paw, sphere, cream, mitten[0], [0, 0, 0], mitten[1]);
    for (const x of [-0.018, 0.018]) stick(leg.paw, toe, pawInk, ...mitten, x, 0, 0.002);
  }
  // A long tail, ringed.
  tail.forEach((segment, i) => part(segment, bag.geo(new CapsuleGeometry(0.05 - i * 0.003, 0.06, 6, 14)), i % 2 ? marking : fur, [0, 0.04, 0]));
  part(neck, bag.geo(new TorusGeometry(0.14, 0.022, 10, 32)), collar, [0, 0.03, 0], [Math.PI / 2 - 0.35, 0, 0], 1, 'thin');

  // The head, whisker pads and the drawn-on face.
  const HEAD: [V3, V3] = [[0, 0, 0], [0.33, 0.29, 0.3]];
  part(head, sphere, fur, HEAD[0], [0, 0, 0], HEAD[1]);
  const PADS: [V3, V3][] = [-1, 1].map((side) => [[side * 0.05, -0.105, 0.225], [0.075, 0.058, 0.06]]);
  for (const [centre, radii] of PADS) part(head, sphere, cream, centre, [0, 0, 0], radii, 'none');
  const brow = stroke(bag, 0.013, 0.055);
  for (const x of [-0.05, 0, 0.05]) stick(head, brow, marking, ...HEAD, x, 0.2, 0.002);
  stick(head, sphere, pink, ...HEAD, 0, -0.06, -0.004, 0, [0.03, 0.022, 0.016]); // nose
  const smile = arc(bag, 0.022, Math.PI * 0.95, 0.007);
  for (const side of [-1, 1]) stick(head, smile, faceInk, ...PADS[side < 0 ? 0 : 1]!, side * 0.024, -0.1, 0.002);
  const whisker = stroke(bag, 0.004, 0.06);
  for (const side of [-1, 1]) for (const k of [-1, 0, 1]) stick(head, whisker, faceInk, ...HEAD, side * 0.25, -0.095 + k * 0.022, 0.003, Math.PI / 2 + side * k * 0.15);
  // Round eyes: the chosen colour round a big dark pupil, one highlight; asleep, two downward arcs.
  const eyeShape = bag.geo(new SphereGeometry(1, 20, 14));
  eyes.forEach((eye, i) => {
    const side = i ? 1 : -1, centre: V3 = [-side * 0.11, 0, 0];
    stick(eye, eyeShape, iris, centre, HEAD[1], 0, 0, 0, 0, [0.054, 0.062, 0.02]);
    stick(eye, eyeShape, pupil, centre, HEAD[1], 0.002, 0.006, 0.004, 0, [0.04, 0.05, 0.016]);
    stick(eye, eyeShape, shine, centre, HEAD[1], 0.016, 0.024, 0.012, 0, [0.016, 0.018, 0.008]);
  });
  const lids = [-1, 1].map((side) => { const lid = stick(head, arc(bag, 0.038, Math.PI * 0.8, 0.01), faceInk, ...HEAD, side * 0.11, -0.005, 0.006, Math.PI); lid.visible = false; return lid; });
  const hatch = stroke(bag, 0.008, 0.03);
  for (const side of [-1, 1]) for (const k of [-1, 0, 1]) stick(head, hatch, blush, ...HEAD, side * (0.19 + k * 0.024), -0.06, 0.004, side * 0.45);
  // A small mouth on the jaw that opens for a meow; the tongue shows only then.
  const mouth = joint(jaw, 0, -0.005, 0.07);
  put(mouth, bag.geo(new SphereGeometry(1, 20, 12, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2)), faceInk, [0, 0.01, 0], [0.5, 0, 0], [0.04, 0.036, 0.016]);
  const tongue: Mesh = put(mouth, bag.geo(new SphereGeometry(1, 16, 10)), pink, [0, -0.015, 0.008], [0.5, 0, 0], [0.024, 0.018, 0.015]);
  // Pointed ears with pink insides.
  const earCone = bag.geo(new ConeGeometry(0.11, 0.19, 24, 2)), innerCone = bag.geo(new ConeGeometry(0.065, 0.12, 20, 1));
  ears.forEach((ear, i) => {
    const side = i ? 1 : -1;
    part(ear, earCone, fur, [0, 0.075, 0], [-0.1, 0, side * -0.35], [1, 1, 0.55]);
    put(ear, innerCone, pink, [side * -0.01, 0.065, 0.035], [-0.1, 0, side * -0.35], [1, 1, 0.3]);
  });

  const shadow = contactShadow(bag, root, 1.1, 1.3);
  const sockets = {
    nose: joint(head, 0, -0.07, 0.32), mouth: joint(jaw, 0, -0.01, 0.1),
    pawL: joint(legs.fl.paw, 0, -0.035, 0.06), pawR: joint(legs.fr.paw, 0, -0.035, 0.06),
  };
  return {
    kind: 'cat', bodyY: 0.34, height: 1.18,
    root, body, neck, head, jaw, tongue, eyes, lids, ears, tail, legs, shadow, sockets,
    face(pose) {
      mouth.scale.set(1, 0.25 + pose.mouth * 0.9, 1);
      tongue.visible = pose.mouth > 0.15; tongue.position.z = 0.008; tongue.scale.z = 0.015;
    },
    lines,
    paint(settings) {
      const look = CAT_COATS[settings.catCoat ?? 'grey'] ?? CAT_COATS.grey;
      const third = look.stripe ?? look.patchA ?? look.fur;
      fur.uniforms.color.value.set(look.fur); coat.uniforms.color.value.set(look.fur);
      cream.uniforms.color.value.set(look.cream); coat.uniforms.second.value.set(look.cream);
      marking.uniforms.color.value.set(third); coat.uniforms.third.value.set(third);
      faceInk.uniforms.color.value.set(lightness(look.fur) < 0.12 ? FACE.pale : LINE);
      pawInk.uniforms.color.value.set(lightness(look.cream) < 0.12 ? FACE.pale : LINE);
      iris.uniforms.color.value.set((CAT_EYES[settings.eyes ?? 'amber'] ?? CAT_EYES.amber).iris);
      collar.uniforms.color.value.set(COLLARS[settings.collar ?? 'sapphire'] ?? COLLARS.sapphire);
    },
    dispose() {
      root.removeFromParent();
      bag.dispose();
    },
  };
}
