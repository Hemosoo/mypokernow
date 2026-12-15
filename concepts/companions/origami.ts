/**
 * Origami: the companion folded from one sheet of paper. Every part is a crisp
 * faceted solid; the coloured side of the sheet faces up and the white reverse
 * shows wherever a fold turns under (belly, chin, inner ears). Thin crease lines
 * mark every fold. Grown-up proportions: a small head, a long snout, no giant eyes.
 */
import { BufferGeometry, Color, EdgesGeometry, Group, LineBasicMaterial, LineSegments, Mesh, MeshStandardMaterial, Vector3, type Material } from 'three';
import { Bag, catSkeleton, contactShadow, dogSkeleton, faceTints, hull, joint, put, ring, ringY, type PuppyRig } from './kit';

type Role = 'main' | 'under' | 'accent' | 'dark' | 'collar' | 'eye' | 'tongue';
interface Palette { main: string; under: string; accent: string; dark: string; collar: string; eye: string; tongue: string }

function folder(bag: Bag, palette: Palette) {
  const paper = bag.mat(new MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.92, metalness: 0 }));
  const crease = bag.mat(new LineBasicMaterial({ color: '#2b2118', transparent: true, opacity: 0.22 }));
  const parts: { geometry: BufferGeometry; role: Role }[] = [];
  const shade = (hex: string, k: number): [number, number, number] => { const c = new Color(hex); return [c.r * k, c.g * k, c.b * k]; };
  // Each facet a hair lighter or darker, as separate panes of a folded sheet catch the light.
  const tint = (role: Role) => (n: Vector3, i: number): [number, number, number] => {
    const jitter = 0.94 + ((i * 7919) % 13) / 13 * 0.1;
    if (role === 'main') return shade(n.y < -0.42 ? palette.under : palette.main, jitter);
    return shade(palette[role], jitter);
  };
  const fold = (parent: Group, geometry: BufferGeometry, role: Role, p?: [number, number, number], r?: [number, number, number], s?: [number, number, number] | number, lines = true): Mesh => {
    const g = bag.geo(faceTints(geometry, tint(role)));
    parts.push({ geometry: g, role });
    const mesh = put(parent, g, paper, p, r, s);
    if (lines) mesh.add(new LineSegments(bag.geo(new EdgesGeometry(g, 8)), crease));
    return mesh;
  };
  const repaint = (next: Palette): void => {
    Object.assign(palette, next);
    for (const part of parts) {
      const tinted = faceTints(part.geometry, tint(part.role));
      part.geometry.setAttribute('color', tinted.attributes.color!);
    }
  };
  return { fold, repaint, materials: [paper, crease] as Material[] };
}

/** A tapered square-section strut from y=0 down to y=-length, turned 45° so an edge faces forward. */
const strut = (top: number, bottom: number, length: number, sides = 4): BufferGeometry =>
  hull([...ringY(sides, top, top, 0, 0, Math.PI / 4), ...ringY(sides, bottom, bottom, -length, 0, Math.PI / 4)]);

const DOG_PALETTES: Record<string, Palette> = {
  golden: { main: '#d98f4e', under: '#f6efe2', accent: '#8f4f2b', dark: '#231a16', collar: '#c8434f', eye: '#1b1412', tongue: '#e8687a' },
  chocolate: { main: '#7b4a2c', under: '#efe3d0', accent: '#4a2a1a', dark: '#1a120e', collar: '#c8434f', eye: '#120c0a', tongue: '#e8687a' },
  cream: { main: '#ecd6b0', under: '#fbf7ef', accent: '#c4925f', dark: '#2a201a', collar: '#c8434f', eye: '#1b1412', tongue: '#e8687a' },
  midnight: { main: '#3a3634', under: '#e7e0d6', accent: '#1f1c1b', dark: '#121010', collar: '#c8434f', eye: '#0c0a0a', tongue: '#e8687a' },
  silver: { main: '#b5b9c0', under: '#f7f7f4', accent: '#70747c', dark: '#1f2024', collar: '#c8434f', eye: '#14151a', tongue: '#e8687a' },
};

export function buildOrigamiDog(): PuppyRig {
  const bag = new Bag();
  const palette = { ...DOG_PALETTES.golden! };
  const { fold, repaint } = folder(bag, palette);
  const root = new Group(); root.name = 'origami-dog';
  const { body, legs, tail, neck, head, jaw, eyes, ears } = dogSkeleton(root);

  // Torso: a folded barrel, deep at the chest and tucked up at the waist.
  fold(body, hull([
    [0, -0.2, 0.27], [0, 0.24, 0.24],
    ...ring(8, 0.16, 0.2, 0.3, 0.06, 0.3),
    ...ring(9, 0.22, 0.25, 0.16, 0.06, 0.1),
    ...ring(8, 0.2, 0.22, 0.02, 0.08, 0.45),
    ...ring(8, 0.18, 0.18, -0.13, 0.1, 0.2),
    ...ring(9, 0.21, 0.21, -0.3, 0.07, 0.6),
    [0, 0.12, -0.44], [0, -0.02, -0.42],
  ]), 'main');
  // Layered flaps, as an origami model is built: a shoulder fold and a haunch fold on each side, and a ridge down the back.
  for (const side of [-1, 1]) {
    fold(body, hull([[side * 0.2, 0.2, 0.22], [side * 0.235, 0.05, 0.24], [side * 0.225, -0.08, 0.14], [side * 0.235, 0.12, 0.05], [side * 0.2, 0.15, 0.16]]), 'accent');
    fold(body, hull([[side * 0.21, 0.18, -0.2], [side * 0.225, 0.02, -0.38], [side * 0.225, -0.1, -0.28], [side * 0.225, 0.1, -0.12], [side * 0.19, 0.12, -0.3]]), 'accent');
  }
  fold(body, hull([[0, 0.29, 0.2], [-0.04, 0.24, 0.22], [0.04, 0.24, 0.22], [0, 0.26, -0.32], [-0.03, 0.22, -0.3], [0.03, 0.22, -0.3]]), 'accent');
  // A folded white bib down the chest, creased once along the middle.
  fold(body, hull([[-0.12, 0.17, 0.3], [0.12, 0.17, 0.3], [0, 0.2, 0.29], [-0.08, -0.04, 0.33], [0.08, -0.04, 0.33], [0, 0.04, 0.37], [0, -0.17, 0.29]]), 'under');

  // Legs: tapered square struts, a big folded thigh on the hind legs, wedge paws.
  for (const [key, leg] of Object.entries(legs)) {
    const hind = key.startsWith('b'), side = key.endsWith('l') ? -1 : 1;
    if (hind) fold(leg.hip, hull([[0, 0.12, 0.08], [0, 0.12, -0.12], [side * 0.07, 0.02, -0.02], [-side * 0.05, 0.02, 0], [0, -0.13, -0.03], [side * 0.03, -0.06, 0.06]]), 'main');
    else fold(leg.hip, hull([[0, 0.08, 0.05], [0, 0.08, -0.07], [side * 0.06, 0, 0], [-side * 0.04, 0, 0], [0, -0.1, 0]]), 'main');
    fold(leg.hip, strut(0.055, 0.04, 0.17), 'main', [0, 0, 0]);
    fold(leg.knee, strut(0.04, 0.03, 0.14), 'main');
    fold(leg.paw, hull([[-0.045, -0.07, -0.03], [0.045, -0.07, -0.03], [-0.04, -0.07, 0.08], [0.04, -0.07, 0.08], [0, -0.02, 0.07], [0, 0.0, -0.02], [-0.03, -0.03, 0.02], [0.03, -0.03, 0.02]]), 'under');
  }

  // Tail: five tapering three-sided folds, white at the tip.
  tail.forEach((segment, i) => {
    const r0 = 0.045 - i * 0.006, r1 = 0.04 - i * 0.006;
    fold(segment, hull([...ringY(3, r0, r0, 0, 0, -Math.PI / 2), ...ringY(3, Math.max(0.012, r1), Math.max(0.012, r1), 0.075, 0, -Math.PI / 2)]), i === 4 ? 'under' : 'main');
  });

  // Neck: a folded column under the head, with a paper band for a collar.
  fold(neck, hull([...ringY(6, 0.12, 0.11, -0.02, -0.02), ...ringY(6, 0.09, 0.09, 0.2, 0.04, 0.4)]), 'main');
  fold(neck, hull([...ringY(8, 0.13, 0.12, 0.03, 0), ...ringY(8, 0.13, 0.12, 0.07, 0.01)]), 'collar');
  fold(neck, hull([[-0.03, 0.02, 0.12], [0.03, 0.02, 0.12], [0, -0.04, 0.14], [0, 0.03, 0.15]]), 'accent'); // tag

  // Head: a faceted skull drawn out into a long snout, white underneath.
  head.position.set(0, 0.24, 0.1);
  fold(head, hull([
    [0, 0.16, -0.04], ...ringY(6, 0.13, 0.12, 0.09, -0.03, 0.2), ...ringY(7, 0.15, 0.14, -0.04, 0, 0),
    [0, -0.13, 0.02], ...ring(4, 0.07, 0.05, 0.22, -0.05, Math.PI / 4), [0, -0.02, 0.33], [0, -0.09, 0.31],
  ]), 'main');
  // A darker brow fold across the forehead.
  fold(head, hull([[-0.12, 0.1, 0.06], [0.12, 0.1, 0.06], [0, 0.17, -0.02], [0, 0.07, 0.14]]), 'accent');
  const noseTip = fold(head, hull([[0, -0.015, 0.35], [-0.032, -0.03, 0.32], [0.032, -0.03, 0.32], [0, -0.065, 0.33], [0, -0.02, 0.3]]), 'dark', undefined, undefined, undefined, false);
  void noseTip;
  // The lower jaw opens beneath the snout.
  jaw.position.set(0, -0.09, 0.14);
  fold(jaw, hull([[-0.06, 0.01, -0.02], [0.06, 0.01, -0.02], [0, -0.035, 0.02], [-0.03, 0.0, 0.16], [0.03, 0.0, 0.16], [0, -0.02, 0.15]]), 'under');
  const tongue = fold(jaw, hull([[-0.5, 0, -1], [0.5, 0, -1], [0, 0, 1], [0, -0.6, 0.2]]), 'tongue', [0, 0.012, 0.12], [0, 0, 0], [0.05, 0.03, 0.08], false);
  // Small almond eyes, set into the skull.
  eyes.forEach((eye, i) => {
    const side = i ? 1 : -1;
    eye.position.set(side * 0.095, 0.045, 0.15);
    fold(eye, hull([[-0.034, 0, 0], [0.034, 0, 0], [0, 0.02, 0.01], [0, -0.016, 0.01], [0, 0, -0.012]]), 'eye', [0, 0, 0], [0, side * 0.5, 0], 1, false);
    fold(eye, hull([[-0.006, 0.008, 0.018], [0.002, 0.012, 0.018], [-0.001, 0.003, 0.016]]), 'under', [0, 0, 0], [0, side * 0.5, 0], 1, false);
  });
  // Classic origami dog ears: big triangular flaps folded down over the sides of the head.
  ears.forEach((ear, i) => {
    const side = i ? 1 : -1;
    ear.position.set(side * 0.11, 0.13, -0.02);
    fold(ear, hull([[0, 0.02, 0.06], [0, 0.02, -0.06], [side * 0.07, -0.2, 0.02], [side * 0.025, 0, 0]]), 'accent');
    fold(ear, hull([[side * 0.006, 0.0, 0.04], [side * 0.006, 0.0, -0.04], [side * 0.05, -0.15, 0.015]]), 'under', undefined, undefined, undefined, false);
  });

  const shadow = contactShadow(bag, root);
  const socket = (parent: Group, x: number, y: number, z: number) => joint(parent, x, y, z);
  const sockets = { nose: socket(head, 0, -0.03, 0.36), mouth: socket(jaw, 0, 0, 0.12), pawL: socket(legs.fl.paw, 0, -0.05, 0.08), pawR: socket(legs.fr.paw, 0, -0.05, 0.08) };
  return {
    kind: 'puppy', bodyY: 0.44, height: 1.22,
    root, body, neck, head, jaw, tongue, eyes, ears, tail, legs, shadow, sockets,
    paint(settings) { repaint({ ...(DOG_PALETTES[settings.coat ?? 'golden'] ?? DOG_PALETTES.golden!) }); },
    dispose() { root.removeFromParent(); bag.dispose(); },
  };
}

const CAT_PALETTES: Record<string, Palette> = {
  grey: { main: '#8d9098', under: '#f2efe9', accent: '#4a4c53', dark: '#2a2226', collar: '#3f6fd8', eye: '#e8a72a', tongue: '#e8687a' },
  black: { main: '#2a282e', under: '#4a4750', accent: '#151418', dark: '#c98f9a', collar: '#3f6fd8', eye: '#86c440', tongue: '#e8687a' },
  tabby: { main: '#e39a52', under: '#fbf2e3', accent: '#a85c26', dark: '#5a2f2a', collar: '#3f6fd8', eye: '#86c440', tongue: '#e8687a' },
};

export function buildOrigamiCat(): PuppyRig {
  const bag = new Bag();
  const palette = { ...CAT_PALETTES.grey! };
  const { fold, repaint } = folder(bag, palette);
  const root = new Group(); root.name = 'origami-cat';
  const { body, legs, tail, neck, head, jaw, eyes, ears } = catSkeleton(root);

  // A long, low folded body with a gentle arch.
  fold(body, hull([
    [0, -0.15, 0.22], [0, 0.17, 0.2],
    ...ring(8, 0.15, 0.16, 0.24, 0.03, 0.3),
    ...ring(9, 0.19, 0.2, 0.08, 0.02, 0),
    ...ring(8, 0.18, 0.19, -0.1, 0.03, 0.4),
    ...ring(9, 0.2, 0.2, -0.26, 0.03, 0.1),
    [0, 0.08, -0.38], [0, -0.17, -0.1],
  ]), 'main');
  // Darker stripes folded across the back.
  for (const z of [0.1, -0.02, -0.14]) fold(body, hull([[-0.15, 0.13, z + 0.03], [0.15, 0.13, z + 0.03], [0, 0.225, z], [-0.13, 0.12, z - 0.02], [0.13, 0.12, z - 0.02]]), 'accent', undefined, undefined, undefined, false);

  for (const [key, leg] of Object.entries(legs)) {
    const hind = key.startsWith('b'), side = key.endsWith('l') ? -1 : 1;
    fold(leg.hip, hind
      ? hull([[0, 0.1, 0.06], [0, 0.1, -0.1], [side * 0.06, 0.02, -0.02], [-side * 0.04, 0.02, 0], [0, -0.1, -0.02]])
      : hull([[0, 0.06, 0.04], [0, 0.06, -0.05], [side * 0.05, 0, 0], [-side * 0.03, 0, 0], [0, -0.08, 0]]), 'main');
    fold(leg.hip, strut(0.045, 0.035, 0.14), 'main');
    fold(leg.knee, strut(0.035, 0.028, 0.105), 'main');
    fold(leg.paw, hull([[-0.035, -0.05, -0.02], [0.035, -0.05, -0.02], [-0.03, -0.05, 0.06], [0.03, -0.05, 0.06], [0, -0.01, 0.05], [0, 0.0, -0.01]]), 'under');
  }

  // A long tail of seven narrow folds, ringed with darker paper.
  tail.forEach((segment, i) => {
    const r = 0.036 - i * 0.0035;
    fold(segment, hull([...ringY(3, r, r, 0, 0, -Math.PI / 2), ...ringY(3, r - 0.003, r - 0.003, 0.085, 0, -Math.PI / 2)]), i % 2 ? 'accent' : 'main');
  });

  fold(neck, hull([...ringY(6, 0.1, 0.09, -0.02, -0.02), ...ringY(6, 0.08, 0.08, 0.16, 0.03, 0.4)]), 'main');
  fold(neck, hull([...ringY(8, 0.105, 0.095, 0.03, 0), ...ringY(8, 0.105, 0.095, 0.06, 0.005)]), 'collar');

  // A diamond face: wide at the cheeks, a short muzzle, white chin and cheeks.
  head.position.set(0, 0.22, 0.07);
  fold(head, hull([
    [0, 0.14, -0.02], ...ringY(6, 0.12, 0.1, 0.08, -0.02, 0.25), [-0.17, -0.02, 0.02], [0.17, -0.02, 0.02],
    ...ringY(6, 0.13, 0.11, -0.05, 0, 0), [0, -0.12, 0.08], [-0.05, -0.07, 0.16], [0.05, -0.07, 0.16], [0, -0.03, 0.19], [0, -0.1, -0.05],
  ]), 'main');
  for (const side of [-1, 1]) fold(head, hull([[side * 0.02, -0.06, 0.17], [side * 0.15, -0.04, 0.05], [side * 0.06, -0.12, 0.08], [side * 0.03, -0.1, 0.13]]), 'under');
  fold(head, hull([[-0.025, -0.035, 0.2], [0.025, -0.035, 0.2], [0, -0.06, 0.19], [0, -0.04, 0.17]]), 'dark', undefined, undefined, undefined, false);
  jaw.position.set(0, -0.11, 0.11);
  fold(jaw, hull([[-0.04, 0.01, -0.01], [0.04, 0.01, -0.01], [0, -0.025, 0.02], [0, 0.0, 0.07]]), 'under');
  const tongue = fold(jaw, hull([[-0.5, 0, -1], [0.5, 0, -1], [0, 0, 1]]), 'tongue', [0, 0.008, 0.065], [0, 0, 0], [0.03, 0.02, 0.05], false);
  // Long diamond eyes with a slit pupil; a crease line takes their place asleep.
  const lids = eyes.map((eye, i) => {
    const side = i ? 1 : -1;
    eye.position.set(side * 0.072, 0.03, 0.135);
    fold(eye, hull([[-0.034, 0, 0], [0.034, 0, 0], [0, 0.02, 0.006], [0, -0.016, 0.006], [0, 0, -0.012]]), 'eye', [0, 0, 0], [0, side * 0.45, side * 0.18], 1, false);
    fold(eye, hull([[-0.004, 0.017, 0.012], [0.004, 0.017, 0.012], [0, -0.014, 0.012], [0, 0, 0.004]]), 'dark', [0, 0, 0], [0, side * 0.45, side * 0.18], 1, false);
    const lid = fold(head, hull([[-0.035, 0, 0], [0.035, 0, 0], [0, -0.006, 0.004], [0, 0.004, -0.004]]), 'dark', [side * 0.072, 0.025, 0.142], [0, side * 0.45, side * 0.18 + side * 0.12], 1, false);
    lid.visible = false;
    return lid;
  });
  // Tall pointed ears with a white inner fold.
  ears.forEach((ear, i) => {
    const side = i ? 1 : -1;
    ear.position.set(side * 0.1, 0.1, -0.01);
    fold(ear, hull([[0, 0, 0.05], [0, 0, -0.04], [side * 0.08, 0, 0.0], [side * 0.03, 0.17, -0.01]]), 'main');
    fold(ear, hull([[side * 0.015, 0.01, 0.045], [side * 0.065, 0.01, 0.02], [side * 0.032, 0.13, 0.0]]), 'under', undefined, undefined, undefined, false);
  });

  const shadow = contactShadow(bag, root, 1.05, 1.2);
  const socket = (parent: Group, x: number, y: number, z: number) => joint(parent, x, y, z);
  const sockets = { nose: socket(head, 0, -0.045, 0.21), mouth: socket(jaw, 0, -0.01, 0.07), pawL: socket(legs.fl.paw, 0, -0.035, 0.06), pawR: socket(legs.fr.paw, 0, -0.035, 0.06) };
  return {
    kind: 'cat', bodyY: 0.34, height: 1.0,
    root, body, neck, head, jaw, tongue, eyes, lids, ears, tail, legs, shadow, sockets,
    paint(settings) { repaint({ ...(CAT_PALETTES[settings.catCoat ?? 'grey'] ?? CAT_PALETTES.grey!) }); },
    dispose() { root.removeFromParent(); bag.dispose(); },
  };
}
