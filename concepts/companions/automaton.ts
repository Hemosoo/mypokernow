/**
 * Automaton: a clockwork companion of brass, dark steel and glossy enamel. Gears sit
 * on every hip and shoulder and turn as the legs swing; the eyes are glowing glass
 * lenses in brass bezels; the dog has a wind-up key, the cat a Bastet-style
 * collar of plates. A lean, grown-up silhouette: a whippet, a temple cat.
 */
import {
  Color, CylinderGeometry, ExtrudeGeometry, Group, InstancedMesh, LatheGeometry, Matrix4, MeshPhysicalMaterial, Quaternion, Shape, SphereGeometry, TorusGeometry, Vector2, Vector3,
  type BufferGeometry, type Material,
} from 'three';
import { Bag, catSkeleton, contactShadow, dogSkeleton, hull, joint, put, ring, ringY, type PuppyRig } from './kit';

function gearGeometry(bag: Bag, radius: number, teeth: number, depth: number, hole = 0.35): BufferGeometry {
  const shape = new Shape();
  const inner = radius * 0.84;
  for (let i = 0; i < teeth; i++) {
    const a = (i / teeth) * Math.PI * 2, w = Math.PI / teeth;
    const pts = [[a - w * 0.5, inner], [a - w * 0.3, radius], [a + w * 0.3, radius], [a + w * 0.5, inner]] as const;
    pts.forEach(([ang, r], k) => { const x = Math.cos(ang) * r, y = Math.sin(ang) * r; if (i === 0 && k === 0) shape.moveTo(x, y); else shape.lineTo(x, y); });
  }
  shape.closePath();
  const h = new Shape(); h.absarc(0, 0, radius * hole, 0, Math.PI * 2, true); shape.holes.push(h);
  // Four spokes' worth of windows make it read as a real wheel.
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2 + Math.PI / 4, c = new Vector2(Math.cos(a) * radius * 0.6, Math.sin(a) * radius * 0.6);
    const w = new Shape(); w.absarc(c.x, c.y, radius * 0.15, 0, Math.PI * 2, true); shape.holes.push(w);
  }
  const g = bag.geo(new ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelThickness: depth * 0.2, bevelSize: depth * 0.2, bevelSegments: 1, curveSegments: 6 }));
  g.translate(0, 0, -depth / 2); g.rotateY(Math.PI / 2);
  return g;
}

/** A plate cut from a flat outline, `depth` thick, lying in the x–y plane. */
function plate(bag: Bag, outline: [number, number][], depth: number, holes: [number, number][][] = []): BufferGeometry {
  const s = new Shape(outline.map(([x, y]) => new Vector2(x, y)));
  for (const h of holes) s.holes.push(new Shape(h.map(([x, y]) => new Vector2(x, y))));
  const g = bag.geo(new ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelThickness: depth * 0.3, bevelSize: depth * 0.3, bevelSegments: 1 }));
  g.translate(0, 0, -depth / 2);
  return g;
}

/** Rivets or studs: one instanced draw for any number of small domes. */
function studs(bag: Bag, parent: Group, material: Material, points: [number, number, number][], r = 0.012): InstancedMesh {
  const m = new InstancedMesh(bag.geo(new SphereGeometry(1, 8, 5)), material, points.length);
  const mat = new Matrix4(), q = new Quaternion(), s = new Vector3(r, r, r);
  points.forEach((p, i) => m.setMatrixAt(i, mat.compose(new Vector3(...p), q, s)));
  parent.add(m);
  return m;
}

function materials(bag: Bag, look: { metal: string; enamel: string; lens: string; steel?: string }) {
  const brass = bag.mat(new MeshPhysicalMaterial({ color: look.metal, metalness: 1, roughness: 0.3, envMapIntensity: 1.1 }));
  const steel = bag.mat(new MeshPhysicalMaterial({ color: look.steel ?? '#3b3c42', metalness: 0.9, roughness: 0.42 }));
  const enamel = bag.mat(new MeshPhysicalMaterial({ color: look.enamel, metalness: 0.1, roughness: 0.35, clearcoat: 1, clearcoatRoughness: 0.08 }));
  const lens = bag.mat(new MeshPhysicalMaterial({ color: look.lens, emissive: new Color(look.lens), emissiveIntensity: 1.6, roughness: 0.1, clearcoat: 1 }));
  const red = bag.mat(new MeshPhysicalMaterial({ color: '#b8333f', roughness: 0.4, clearcoat: 0.8 }));
  return { brass, steel, enamel, lens, red };
}

const DOG_LOOKS: Record<string, { metal: string; enamel: string; lens: string }> = {
  golden: { metal: '#d4a24f', enamel: '#1d4f57', lens: '#ffb340' },
  chocolate: { metal: '#c47f45', enamel: '#3b2219', lens: '#ffcf6a' },
  cream: { metal: '#e6cf9a', enamel: '#f1ece2', lens: '#4fc3ff' },
  midnight: { metal: '#c9a253', enamel: '#17171c', lens: '#ff5a4a' },
  silver: { metal: '#c9ccd3', enamel: '#2c3d6b', lens: '#8be0ff' },
};

export function buildAutomatonDog(): PuppyRig {
  const bag = new Bag();
  const m = materials(bag, DOG_LOOKS.golden!);
  const root = new Group(); root.name = 'automaton-dog';
  const { body, legs, tail, neck, head, jaw, eyes, ears } = dogSkeleton(root);

  // Torso: an enamel shell with a deep chest and a tucked waist, girdled by brass bands.
  const profile = [[0.0, -0.43], [0.1, -0.41], [0.17, -0.33], [0.19, -0.22], [0.15, -0.08], [0.18, 0.06], [0.23, 0.17], [0.22, 0.27], [0.15, 0.35], [0.0, 0.38]].map(([r, z]) => new Vector2(r, z));
  const shell = bag.geo(new LatheGeometry(profile, 14));
  shell.rotateX(Math.PI / 2);
  put(body, shell, m.enamel, [0, 0.04, 0], [0, 0, 0], [0.82, 1, 1]);
  for (const [z, r] of [[0.27, 0.22], [0.12, 0.215], [-0.05, 0.155], [-0.22, 0.19]] as const) {
    put(body, bag.geo(new TorusGeometry(1, 0.075, 6, 28)), m.brass, [0, 0.04, z], [0, 0, 0], [r * 0.82, r, 0.12]);
  }
  // A spine of overlapping brass scales, riveted.
  for (let i = 0; i < 9; i++) {
    const z = 0.3 - i * 0.075, y = 0.26 - Math.abs(z - 0.05) * 0.18 + (z < -0.05 ? 0.02 : 0);
    put(body, hull([[-0.045, 0, 0.04], [0.045, 0, 0.04], [-0.035, 0, -0.04], [0.035, 0, -0.04], [0, 0.025, 0.02]]), m.brass, [0, y, z], [0.15, 0, 0]);
  }
  studs(bag, body, m.brass, [0.27, 0.12, -0.05, -0.22].flatMap((z) => [-1, 1].flatMap((side) => [0.35, 1.1, 1.8].map((a) => [side * Math.sin(a) * (z > 0 ? 0.2 : 0.15) * 0.82, 0.04 + Math.cos(a) * (z > 0 ? 0.2 : 0.15), z] as [number, number, number]))), 0.011);
  // The wind-up key on its back.
  const key = joint(body, 0, 0.27, -0.12);
  put(key, bag.geo(new CylinderGeometry(0.014, 0.014, 0.1, 8)), m.steel, [0, 0.05, 0]);
  for (const side of [-1, 1]) put(key, bag.geo(new TorusGeometry(0.045, 0.012, 6, 16)), m.brass, [side * 0.05, 0.12, 0], [0, Math.PI / 2, 0]);
  put(key, bag.geo(new SphereGeometry(0.022, 10, 8)), m.brass, [0, 0.11, 0]);

  // Legs: steel rods in brass sleeves, ball knees, gears at every hip that turn with the stride.
  const gear = gearGeometry(bag, 0.085, 12, 0.025);
  const sleeve = bag.geo(new CylinderGeometry(0.042, 0.034, 0.1, 10));
  const rod = bag.geo(new CylinderGeometry(0.018, 0.018, 1, 8));
  const ball = bag.geo(new SphereGeometry(0.036, 12, 9));
  for (const [k, leg] of Object.entries(legs)) {
    const side = k.endsWith('l') ? -1 : 1, hind = k.startsWith('b');
    put(leg.hip, gear, m.brass, [side * 0.035, 0, 0]);
    put(leg.hip, bag.geo(new CylinderGeometry(0.03, 0.03, 0.05, 10)), m.steel, [side * 0.05, 0, 0], [0, 0, Math.PI / 2]);
    if (hind) put(leg.hip, hull([[0, 0.06, 0.07], [0, 0.06, -0.09], [side * 0.03, -0.1, -0.02], [-side * 0.02, -0.08, 0.0], [0, -0.13, -0.03]]), m.enamel);
    put(leg.hip, sleeve, m.brass, [0, -0.07, 0]);
    put(leg.hip, rod, m.steel, [0, -0.12, 0], [0, 0, 0], [1, 0.09, 1]);
    put(leg.knee, ball, m.brass);
    put(leg.knee, rod, m.steel, [0, -0.065, 0], [0, 0, 0], [0.9, 0.13, 0.9]);
    put(leg.paw, hull([[-0.04, -0.07, -0.03], [0.04, -0.07, -0.03], [-0.045, -0.07, 0.06], [0.045, -0.07, 0.06], [0, -0.07, 0.09], [0, -0.01, 0.04], [-0.03, -0.02, -0.02], [0.03, -0.02, -0.02]]), m.brass);
    studs(bag, leg.paw, m.steel, [[-0.025, -0.06, 0.08], [0, -0.06, 0.092], [0.025, -0.06, 0.08]], 0.012);
  }

  // Tail: a chain of brass links, tapering to a lens tip.
  tail.forEach((segment, i) => {
    const r = 0.04 - i * 0.005;
    put(segment, bag.geo(new TorusGeometry(r, 0.011, 6, 14)), m.brass, [0, 0.03, 0], [0, 0, 0]);
    put(segment, rod, m.steel, [0, 0.03, 0], [0, 0, 0], [0.6, 0.07, 0.6]);
    if (i === 4) put(segment, bag.geo(new SphereGeometry(0.022, 10, 8)), m.lens, [0, 0.07, 0]);
  });

  // Neck: stacked brass discs, a gear collar.
  for (let i = 0; i < 4; i++) put(neck, bag.geo(new CylinderGeometry(0.1 - i * 0.008, 0.105 - i * 0.008, 0.04, 14)), i % 2 ? m.steel : m.brass, [0, 0.02 + i * 0.055, 0.02 + i * 0.012], [0.25, 0, 0]);
  put(neck, gearGeometry(bag, 0.15, 24, 0.018, 0.78), m.brass, [0, 0.0, 0.0], [0, 0, Math.PI / 2 + 0.25]);

  // Head: a long, angular whippet's head in enamel under a brass helm, glowing lenses.
  head.position.set(0, 0.26, 0.09);
  put(head, hull([[0, 0.12, -0.08], ...ringY(6, 0.11, 0.11, 0.05, -0.04, 0.3), ...ringY(6, 0.12, 0.12, -0.06, -0.02), [0, -0.1, 0.03],
    ...ring(4, 0.055, 0.04, 0.24, -0.04, Math.PI / 4), [0, -0.03, 0.34], [0, -0.07, 0.32]]), m.enamel);
  put(head, hull([[-0.12, 0.06, 0.04], [0.12, 0.06, 0.04], [-0.1, 0.07, -0.1], [0.1, 0.07, -0.1], [0, 0.145, -0.06], [0, 0.1, 0.14], [-0.04, 0.03, 0.26], [0.04, 0.03, 0.26], [0, 0.04, 0.3]]), m.brass);
  studs(bag, head, m.steel, [[-0.08, 0.1, -0.04], [0.08, 0.1, -0.04], [-0.06, 0.09, 0.08], [0.06, 0.09, 0.08], [0, 0.125, 0.0]], 0.01);
  put(head, bag.geo(new SphereGeometry(0.028, 12, 9)), m.steel, [0, -0.035, 0.345], [0, 0, 0], [1.1, 0.8, 0.9]);
  jaw.position.set(0, -0.085, 0.12);
  put(jaw, hull([[-0.06, 0, -0.04], [0.06, 0, -0.04], [-0.035, 0, 0.18], [0.035, 0, 0.18], [0, -0.035, 0.03], [0, -0.02, 0.16]]), m.brass);
  put(jaw, bag.geo(new CylinderGeometry(0.012, 0.012, 0.15, 8)), m.steel, [0, 0, -0.04], [0, 0, Math.PI / 2]);
  const tongue = put(jaw, bag.geo(new SphereGeometry(1, 10, 6)), m.red, [0, 0.008, 0.12], [0, 0, 0], [0.035, 0.008, 0.08]);
  eyes.forEach((eye, i) => {
    const side = i ? 1 : -1;
    eye.position.set(side * 0.085, 0.03, 0.15);
    const lensDisc = put(eye, bag.geo(new CylinderGeometry(0.026, 0.026, 0.012, 16)), m.lens, [0, 0, 0], [Math.PI / 2, 0, 0]);
    lensDisc.rotation.y = side * 0.55;
    put(eye, bag.geo(new TorusGeometry(0.03, 0.008, 6, 18)), m.brass, [0, 0, 0.002], [0, side * 0.55, 0]);
  });
  // Tall, pointed brass ears on hinges.
  const earPlate = plate(bag, [[0, 0], [0.07, 0.0], [0.02, 0.2]], 0.012, [[[0.02, 0.03], [0.05, 0.03], [0.025, 0.14]]]);
  ears.forEach((ear, i) => {
    const side = i ? 1 : -1;
    ear.position.set(side * 0.08, 0.1, -0.05);
    const p = put(ear, earPlate, m.brass, [side > 0 ? 0 : 0, 0, 0], [0.1, side * -0.35, side * -0.15]);
    if (side < 0) p.scale.x = -1;
    put(ear, bag.geo(new CylinderGeometry(0.014, 0.014, 0.05, 8)), m.steel, [side * 0.025, 0, 0], [0, 0, Math.PI / 2]);
  });

  const shadow = contactShadow(bag, root);
  const sockets = { nose: joint(head, 0, -0.035, 0.37), mouth: joint(jaw, 0, 0, 0.12), pawL: joint(legs.fl.paw, 0, -0.05, 0.08), pawR: joint(legs.fr.paw, 0, -0.05, 0.08) };
  return {
    kind: 'puppy', bodyY: 0.44, height: 1.2,
    root, body, neck, head, jaw, tongue, eyes, ears, tail, legs, shadow, sockets,
    paint(settings) {
      const look = DOG_LOOKS[settings.coat ?? 'golden'] ?? DOG_LOOKS.golden!;
      m.brass.color.set(look.metal); m.enamel.color.set(look.enamel); m.lens.color.set(look.lens); m.lens.emissive.set(look.lens);
    },
    dispose() { root.removeFromParent(); bag.dispose(); },
  };
}

const CAT_LOOKS: Record<string, { metal: string; enamel: string; lens: string; inlay: string }> = {
  grey: { metal: '#d9b25a', enamel: '#141318', lens: '#5ee08a', inlay: '#2251a8' },
  black: { metal: '#d9b25a', enamel: '#0d0d10', lens: '#ffcf4a', inlay: '#2a8f8f' },
  tabby: { metal: '#e0b064', enamel: '#7a3b1f', lens: '#5ee08a', inlay: '#1f5ea8' },
};

export function buildAutomatonCat(): PuppyRig {
  const bag = new Bag();
  const look = { ...CAT_LOOKS.grey! };
  const m = materials(bag, look);
  const inlay = bag.mat(new MeshPhysicalMaterial({ color: look.inlay, roughness: 0.25, clearcoat: 1, metalness: 0.2 }));
  const root = new Group(); root.name = 'automaton-cat';
  const { body, legs, tail, neck, head, jaw, eyes, ears } = catSkeleton(root);

  // A sleek black-enamel body with gold bands, like a temple cat cast in bronze.
  const profile = [[0, -0.38], [0.1, -0.36], [0.17, -0.28], [0.19, -0.16], [0.17, -0.04], [0.17, 0.08], [0.18, 0.18], [0.15, 0.26], [0.08, 0.31], [0, 0.32]].map(([r, z]) => new Vector2(r, z));
  const shell = bag.geo(new LatheGeometry(profile, 14)); shell.rotateX(Math.PI / 2);
  put(body, shell, m.enamel, [0, 0.02, 0], [0, 0, 0], [1, 0.95, 1]);
  for (const [z, r] of [[0.2, 0.18], [-0.04, 0.17], [-0.24, 0.19]] as const) put(body, bag.geo(new TorusGeometry(1, 0.06, 6, 28)), m.brass, [0, 0.02, z], [0, 0, 0], [r, r * 0.95, 0.1]);
  // Gold rosettes along the flanks.
  studs(bag, body, m.brass, [-1, 1].flatMap((side) => [0.12, 0.04, -0.12, -0.18].map((z, i) => [side * 0.168, 0.04 + (i % 2) * 0.04, z] as [number, number, number])), 0.016);

  const gear = gearGeometry(bag, 0.06, 10, 0.02);
  const rod = bag.geo(new CylinderGeometry(0.03, 0.024, 1, 10));
  for (const [k, leg] of Object.entries(legs)) {
    const side = k.endsWith('l') ? -1 : 1, hind = k.startsWith('b');
    put(leg.hip, gear, m.brass, [side * 0.03, 0, 0]);
    if (hind) put(leg.hip, hull([[0, 0.07, 0.06], [0, 0.07, -0.07], [side * 0.03, -0.07, -0.01], [-side * 0.02, -0.06, 0.0], [0, -0.1, -0.02]]), m.enamel);
    put(leg.hip, rod, m.enamel, [0, -0.065, 0], [0, 0, 0], [1, 0.13, 1]);
    put(leg.knee, bag.geo(new TorusGeometry(0.027, 0.008, 6, 14)), m.brass, [0, 0, 0], [Math.PI / 2, 0, 0]);
    put(leg.knee, rod, m.enamel, [0, -0.05, 0], [0, 0, 0], [0.85, 0.1, 0.85]);
    put(leg.paw, bag.geo(new SphereGeometry(1, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2)), m.brass, [0, -0.05, 0.015], [0, 0, 0], [0.04, 0.04, 0.055]);
  }

  // The tail: seven vertebrae, gold rings on black enamel.
  tail.forEach((segment, i) => {
    const r = 0.032 - i * 0.0028;
    put(segment, bag.geo(new CylinderGeometry(r * 0.9, r, 0.07, 10)), m.enamel, [0, 0.04, 0]);
    put(segment, bag.geo(new TorusGeometry(r, 0.007, 6, 14)), m.brass, [0, 0.005, 0], [Math.PI / 2, 0, 0]);
    if (i === 6) put(segment, bag.geo(new SphereGeometry(r, 10, 8)), m.brass, [0, 0.08, 0]);
  });

  // A broad usekh collar: alternating gold and lapis plates fanned round the neck.
  put(neck, bag.geo(new CylinderGeometry(0.075, 0.09, 0.2, 12)), m.enamel, [0, 0.08, 0.02], [0.25, 0, 0]);
  const collar = joint(neck, 0, 0.03, 0.01); collar.rotation.x = 0.3;
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    const tile = put(collar, hull([[-0.022, 0, 0], [0.022, 0, 0], [-0.03, -0.05, 0.03], [0.03, -0.05, 0.03], [0, -0.025, 0.04]]), i % 2 ? inlay : m.brass, [Math.sin(a) * 0.1, 0, Math.cos(a) * 0.1]);
    tile.rotation.y = a;
  }

  // A slim wedge head with tall ears, kohl-lined lenses and gold whiskers.
  head.position.set(0, 0.22, 0.07);
  put(head, hull([[0, 0.11, -0.05], ...ringY(7, 0.11, 0.1, 0.05, -0.02, 0.2), [-0.13, -0.02, 0.0], [0.13, -0.02, 0.0], ...ringY(6, 0.11, 0.1, -0.06, 0), [0, -0.11, 0.05],
    [-0.04, -0.06, 0.15], [0.04, -0.06, 0.15], [0, -0.03, 0.18]]), m.enamel);
  put(head, hull([[-0.03, 0.11, -0.04], [0.03, 0.11, -0.04], [0, 0.115, 0.03], [-0.015, 0.06, 0.12], [0.015, 0.06, 0.12], [0, 0.0, 0.17]]), m.brass);
  put(head, hull([[-0.022, -0.035, 0.185], [0.022, -0.035, 0.185], [0, -0.055, 0.18], [0, -0.04, 0.16]]), m.brass);
  jaw.position.set(0, -0.1, 0.1);
  put(jaw, hull([[-0.035, 0, -0.01], [0.035, 0, -0.01], [0, -0.02, 0.02], [0, 0, 0.06]]), m.enamel);
  const tongue = put(jaw, bag.geo(new SphereGeometry(1, 10, 6)), m.red, [0, 0.006, 0.065], [0, 0, 0], [0.022, 0.006, 0.05]);
  const almond = plate(bag, [[-0.04, 0], [-0.015, 0.018], [0.02, 0.016], [0.045, 0.004], [0.02, -0.014], [-0.015, -0.014]], 0.006);
  const rim = plate(bag, [[-0.052, 0], [-0.018, 0.026], [0.024, 0.024], [0.062, 0.006], [0.024, -0.02], [-0.018, -0.02]], 0.004, [[[-0.04, 0], [-0.015, 0.018], [0.02, 0.016], [0.045, 0.004], [0.02, -0.014], [-0.015, -0.014]]]);
  const lids = eyes.map((eye, i) => {
    const side = i ? 1 : -1;
    eye.position.set(side * 0.068, 0.025, 0.125);
    const lens = put(eye, almond, m.lens, [0, 0, 0], [0, side * 0.5, side * 0.15]); if (side < 0) lens.scale.x = -1;
    const kohl = put(eye, rim, m.brass, [0, 0, 0.003], [0, side * 0.5, side * 0.15]); if (side < 0) kohl.scale.x = -1;
    put(eye, bag.geo(new CylinderGeometry(0.004, 0.004, 0.028, 6)), m.enamel, [side * 0.004, 0, 0.008], [0, 0, 0]);
    const lid = put(head, rim, m.brass, [side * 0.068, 0.02, 0.13], [0, side * 0.5, side * 0.15], [side, 0.25, 1]);
    lid.visible = false;
    return lid;
  });
  for (const side of [-1, 1]) for (const lift of [0.006, -0.012]) put(head, bag.geo(new CylinderGeometry(0.0022, 0.0012, 0.17, 4)), m.brass, [side * 0.1, -0.07 + lift, 0.11], [0, side * 0.35, side * (Math.PI / 2 - 0.1 + lift * 6)]);
  // Tall ears: a gold frame round a lapis inlay.
  const frame = plate(bag, [[0, 0], [0.09, 0], [0.03, 0.2]], 0.01, [[[0.02, 0.02], [0.065, 0.02], [0.032, 0.15]]]);
  const inner = plate(bag, [[0.02, 0.02], [0.065, 0.02], [0.032, 0.15]], 0.006);
  ears.forEach((ear, i) => {
    const side = i ? 1 : -1;
    ear.position.set(side * 0.05, 0.08, -0.02);
    for (const [g, mm] of [[frame, m.brass], [inner, inlay]] as const) { const p = put(ear, g, mm, [0, 0, mm === inlay ? 0.002 : 0], [-0.1, side * -0.2, side * -0.25]); if (side < 0) p.scale.x = -1; }
  });

  const shadow = contactShadow(bag, root, 1.05, 1.2);
  const sockets = { nose: joint(head, 0, -0.045, 0.2), mouth: joint(jaw, 0, -0.01, 0.07), pawL: joint(legs.fl.paw, 0, -0.035, 0.06), pawR: joint(legs.fr.paw, 0, -0.035, 0.06) };
  return {
    kind: 'cat', bodyY: 0.34, height: 1.02,
    root, body, neck, head, jaw, tongue, eyes, lids, ears, tail, legs, shadow, sockets,
    paint(settings) {
      const next = CAT_LOOKS[settings.catCoat ?? 'grey'] ?? CAT_LOOKS.grey!;
      m.brass.color.set(next.metal); m.enamel.color.set(next.enamel); m.lens.color.set(next.lens); m.lens.emissive.set(next.lens); inlay.color.set(next.inlay);
    },
    dispose() { root.removeFromParent(); bag.dispose(); },
  };
}
