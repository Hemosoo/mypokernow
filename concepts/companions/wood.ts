/**
 * Woodcarved: a hand-made folk toy. Rounded blocks of pale wood, hand-painted with
 * a folk pattern (scallops, dots and a flower on each flank), turned spindle legs on
 * pegs, a tail of graduated painted beads, painted eyes with lashes. Warm, crafted,
 * and nothing like a plush 3D puppy.
 */
import { Color, CylinderGeometry, Group, LatheGeometry, MeshStandardMaterial, SphereGeometry, Vector2, type BufferGeometry } from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { Bag, canvasTexture, catSkeleton, contactShadow, dogSkeleton, hull, joint, put, type PuppyRig } from './kit';

interface Folk { wood: string; paint: string; trim: string; dot: string; flower: string; ink: string }

/** Pale wood with a soft grain. */
function grain(c: CanvasRenderingContext2D, size: number, wood: string): void {
  c.fillStyle = wood; c.fillRect(0, 0, size, size);
  const base = new Color(wood);
  for (let i = 0; i < 46; i++) {
    const y = (i / 46) * size + Math.sin(i * 1.7) * 6, k = 0.86 + ((i * 37) % 10) / 100;
    c.strokeStyle = `rgba(${Math.round(base.r * 255 * k)},${Math.round(base.g * 255 * k * 0.97)},${Math.round(base.b * 255 * k * 0.92)},0.55)`;
    c.lineWidth = 1 + (i % 3);
    c.beginPath(); c.moveTo(0, y);
    for (let x = 0; x <= size; x += 16) c.lineTo(x, y + Math.sin(x / 40 + i) * 3 + Math.sin(x / 130 + i * 0.3) * 6);
    c.stroke();
  }
}

/** A flank painted in the folk style: a band of colour, scalloped trim, dots and a six-petal flower. */
function flank(c: CanvasRenderingContext2D, size: number, f: Folk, flower = true): void {
  grain(c, size, f.wood);
  c.fillStyle = f.paint; c.fillRect(0, size * 0.12, size, size * 0.76);
  c.fillStyle = f.trim;
  for (let x = 0; x < size; x += size / 10) { c.beginPath(); c.arc(x + size / 20, size * 0.12, size / 20, 0, Math.PI); c.fill(); c.beginPath(); c.arc(x + size / 20, size * 0.88, size / 20, Math.PI, Math.PI * 2); c.fill(); }
  c.fillStyle = f.dot;
  for (let x = size / 20; x < size; x += size / 10) { c.beginPath(); c.arc(x, size * 0.24, size * 0.012, 0, Math.PI * 2); c.fill(); c.beginPath(); c.arc(x, size * 0.76, size * 0.012, 0, Math.PI * 2); c.fill(); }
  if (!flower) return;
  const cx = size / 2, cy = size / 2, r = size * 0.16;
  for (let i = 0; i < 6; i++) {
    const a = i * Math.PI / 3;
    c.fillStyle = i % 2 ? f.flower : f.trim;
    c.beginPath(); c.ellipse(cx + Math.cos(a) * r * 0.85, cy + Math.sin(a) * r * 0.85, r * 0.62, r * 0.3, a, 0, Math.PI * 2); c.fill();
  }
  c.fillStyle = f.dot; c.beginPath(); c.arc(cx, cy, r * 0.32, 0, Math.PI * 2); c.fill();
  c.strokeStyle = f.trim; c.lineWidth = size * 0.012;
  for (const s of [-1, 1]) { c.beginPath(); c.moveTo(cx + s * r * 1.6, cy); c.quadraticCurveTo(cx + s * r * 2.6, cy - r * 1.2, cx + s * r * 3.2, cy - r * 0.2); c.stroke(); for (const t of [0.5, 0.8]) { c.beginPath(); c.arc(cx + s * r * (1.6 + t * 1.6), cy - r * (t * 0.9), size * 0.018, 0, Math.PI * 2); c.fillStyle = f.flower; c.fill(); } }
}

/** A turned spindle: bead, cove, bead, tapering down. */
function spindle(bag: Bag, length: number, r: number): BufferGeometry {
  const pts: Vector2[] = [];
  // A collar bead near the top, then a long smooth taper: a turned table leg in miniature.
  for (let i = 0; i <= 18; i++) {
    const t = i / 18, y = -t * length;
    const bulge = r * (1 - 0.32 * t) + r * 0.22 * Math.exp(-(((t - 0.16) / 0.07) ** 2)) - r * 0.12 * Math.exp(-(((t - 0.3) / 0.06) ** 2));
    pts.push(new Vector2(Math.max(0.004, bulge), y));
  }
  return bag.geo(new LatheGeometry(pts.reverse(), 12));
}

function woodShop(bag: Bag, folk: Folk) {
  const side = { f: { ...folk } };
  const woodTex = canvasTexture(bag, 256, (c, s) => grain(c, s, folk.wood));
  const flankTex = canvasTexture(bag, 512, (c, s) => flank(c, s, folk));
  const plainTex = canvasTexture(bag, 256, (c, s) => flank(c, s, folk, false));
  const wood = bag.mat(new MeshStandardMaterial({ map: woodTex, roughness: 0.62 }));
  const flanked = bag.mat(new MeshStandardMaterial({ map: flankTex, roughness: 0.5 }));
  const banded = bag.mat(new MeshStandardMaterial({ map: plainTex, roughness: 0.5 }));
  const paint = bag.mat(new MeshStandardMaterial({ color: folk.paint, roughness: 0.42 }));
  const trim = bag.mat(new MeshStandardMaterial({ color: folk.trim, roughness: 0.42 }));
  const dot = bag.mat(new MeshStandardMaterial({ color: folk.dot, roughness: 0.4 }));
  const ink = bag.mat(new MeshStandardMaterial({ color: folk.ink, roughness: 0.35 }));
  const white = bag.mat(new MeshStandardMaterial({ color: '#fbf6ea', roughness: 0.4 }));
  const red = bag.mat(new MeshStandardMaterial({ color: '#c8362f', roughness: 0.4 }));
  // A box with painted flanks and plain wood elsewhere: +x, -x, +y, -y, +z, -z.
  const box = (w: number, h: number, d: number, radius: number, painted = true) => ({ geometry: bag.geo(new RoundedBoxGeometry(w, h, d, 3, radius)), materials: painted ? [flanked, flanked, banded, wood, wood, wood] : wood });
  const repaint = (next: Folk): void => {
    side.f = next;
    const draw = (t: typeof woodTex, size: number, fn: (c: CanvasRenderingContext2D, s: number) => void) => { const c = (t.image as HTMLCanvasElement).getContext('2d')!; fn(c, size); t.needsUpdate = true; };
    draw(woodTex, 256, (c, s) => grain(c, s, next.wood)); draw(flankTex, 512, (c, s) => flank(c, s, next)); draw(plainTex, 256, (c, s) => flank(c, s, next, false));
    paint.color.set(next.paint); trim.color.set(next.trim); dot.color.set(next.dot); ink.color.set(next.ink);
  };
  return { wood, flanked, paint, trim, dot, ink, white, red, box, repaint };
}

function boxMesh(parent: Group, b: { geometry: BufferGeometry; materials: MeshStandardMaterial | MeshStandardMaterial[] }, p: [number, number, number], r: [number, number, number] = [0, 0, 0]) {
  return put(parent, b.geometry, b.materials as never, p, r);
}

const DOG_FOLK: Record<string, Folk> = {
  golden: { wood: '#e8c99a', paint: '#c8362f', trim: '#f4e6c4', dot: '#f1b43a', flower: '#2f6fb0', ink: '#231812' },
  chocolate: { wood: '#a87449', paint: '#1f4f8c', trim: '#f1e4c6', dot: '#e8b23a', flower: '#c8362f', ink: '#1a110c' },
  cream: { wood: '#f2dfbd', paint: '#3a7d5c', trim: '#fbf3df', dot: '#e8b23a', flower: '#c8362f', ink: '#231812' },
  midnight: { wood: '#5a4636', paint: '#1d1d24', trim: '#e9d9b6', dot: '#d9a33a', flower: '#c8362f', ink: '#0f0c0a' },
  silver: { wood: '#d9d2c6', paint: '#5a7fb0', trim: '#f8f4ec', dot: '#f1c45a', flower: '#c8362f', ink: '#1e1e22' },
};

export function buildWoodDog(): PuppyRig {
  const bag = new Bag();
  const w = woodShop(bag, DOG_FOLK.golden!);
  const root = new Group(); root.name = 'wood-dog';
  const { body, legs, tail, neck, head, jaw, eyes, ears } = dogSkeleton(root);

  boxMesh(body, w.box(0.38, 0.34, 0.8, 0.09), [0, 0.06, -0.03]);
  // Turned legs on wooden pegs, with ball feet.
  const leg = spindle(bag, 0.17, 0.05), shin = spindle(bag, 0.14, 0.042);
  const peg = bag.geo(new CylinderGeometry(0.032, 0.032, 0.05, 12));
  for (const [k, l] of Object.entries(legs)) {
    const side = k.endsWith('l') ? -1 : 1;
    put(l.hip, peg, w.dot, [side * 0.02, 0, 0], [0, 0, Math.PI / 2]);
    put(l.hip, leg, w.wood);
    put(l.knee, bag.geo(new SphereGeometry(0.04, 12, 9)), w.paint);
    put(l.knee, shin, w.wood, [0, -0.01, 0]);
    put(l.paw, bag.geo(new SphereGeometry(1, 14, 10)), w.ink, [0, -0.035, 0.02], [0, 0, 0], [0.055, 0.042, 0.07]);
  }
  // A tail of graduated beads, alternating colours.
  tail.forEach((segment, i) => put(segment, bag.geo(new SphereGeometry(0.048 - i * 0.006, 14, 10)), [w.paint, w.dot, w.trim][i % 3]!, [0, 0.03, 0]));
  // A painted collar with a bead.
  put(neck, bag.geo(new CylinderGeometry(0.1, 0.12, 0.16, 14)), w.wood, [0, 0.07, 0.01], [0.3, 0, 0]);
  put(neck, bag.geo(new CylinderGeometry(0.125, 0.125, 0.04, 16)), w.red, [0, 0.03, 0.0], [0.3, 0, 0]);
  put(neck, bag.geo(new SphereGeometry(0.03, 12, 9)), w.dot, [0, -0.01, 0.13]);

  // A block head with a carved snout, painted eyes and lashes, a round black nose.
  head.position.set(0, 0.25, 0.08);
  boxMesh(head, { geometry: bag.geo(new RoundedBoxGeometry(0.28, 0.25, 0.26, 3, 0.07)), materials: w.wood }, [0, 0.0, 0.0]);
  boxMesh(head, { geometry: bag.geo(new RoundedBoxGeometry(0.17, 0.12, 0.17, 3, 0.045)), materials: w.wood }, [0, -0.05, 0.16]);
  put(head, bag.geo(new SphereGeometry(0.035, 14, 10)), w.ink, [0, -0.02, 0.255]);
  // A painted forehead flower.
  for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2; put(head, bag.geo(new SphereGeometry(1, 10, 6)), i % 2 ? w.paint : w.trim, [Math.cos(a) * 0.025, 0.09 + Math.sin(a) * 0.025, 0.128], [0, 0, a], [0.018, 0.009, 0.004]); }
  put(head, bag.geo(new SphereGeometry(0.012, 8, 6)), w.dot, [0, 0.09, 0.131]);
  jaw.position.set(0, -0.11, 0.1);
  boxMesh(jaw, { geometry: bag.geo(new RoundedBoxGeometry(0.15, 0.05, 0.15, 2, 0.02)), materials: w.wood }, [0, 0.0, 0.07]);
  const tongue = put(jaw, bag.geo(new SphereGeometry(1, 12, 8)), w.red, [0, 0.02, 0.12], [0, 0, 0], [0.04, 0.012, 0.08]);
  eyes.forEach((eye, i) => {
    const side = i ? 1 : -1;
    eye.position.set(side * 0.07, 0.035, 0.132);
    put(eye, bag.geo(new CylinderGeometry(0.03, 0.03, 0.004, 16)), w.white, [0, 0, 0], [Math.PI / 2, 0, 0]);
    put(eye, bag.geo(new CylinderGeometry(0.017, 0.017, 0.004, 14)), w.ink, [side * 0.004, -0.003, 0.003], [Math.PI / 2, 0, 0]);
    for (const a of [0.5, 0.95, 1.4]) put(eye, bag.geo(new CylinderGeometry(0.0035, 0.0035, 0.02, 4)), w.ink, [side * Math.cos(a) * 0.036, Math.sin(a) * 0.036, 0.002], [Math.PI / 2, 0, side * (a - Math.PI / 2)]);
  });
  // Paddle ears, painted on the outside, hanging on pegs.
  ears.forEach((ear, i) => {
    const side = i ? 1 : -1;
    ear.position.set(side * 0.15, 0.08, -0.02);
    put(ear, peg, w.dot, [0, 0, 0], [0, 0, Math.PI / 2], [0.7, 0.6, 0.7]);
    boxMesh(ear, { geometry: bag.geo(new RoundedBoxGeometry(0.04, 0.2, 0.12, 2, 0.018)), materials: [w.flanked, w.flanked, w.wood, w.wood, w.wood, w.wood] }, [side * 0.02, -0.1, 0], [0, 0, side * 0.1]);
  });

  const shadow = contactShadow(bag, root);
  const sockets = { nose: joint(head, 0, -0.02, 0.28), mouth: joint(jaw, 0, 0.0, 0.14), pawL: joint(legs.fl.paw, 0, -0.05, 0.08), pawR: joint(legs.fr.paw, 0, -0.05, 0.08) };
  return {
    kind: 'puppy', bodyY: 0.44, height: 1.14,
    root, body, neck, head, jaw, tongue, eyes, ears, tail, legs, shadow, sockets,
    paint(settings) { w.repaint(DOG_FOLK[settings.coat ?? 'golden'] ?? DOG_FOLK.golden!); },
    dispose() { root.removeFromParent(); bag.dispose(); },
  };
}

const CAT_FOLK: Record<string, Folk> = {
  grey: { wood: '#d9c6a6', paint: '#2f4f86', trim: '#f4ead2', dot: '#e8b23a', flower: '#c8362f', ink: '#1d1714' },
  black: { wood: '#4a3a2e', paint: '#1a1a20', trim: '#e9d9b6', dot: '#d9a33a', flower: '#c8362f', ink: '#0d0a08' },
  tabby: { wood: '#ecc38e', paint: '#d26a2c', trim: '#fbf0da', dot: '#2f6fb0', flower: '#3a7d5c', ink: '#231812' },
};

export function buildWoodCat(): PuppyRig {
  const bag = new Bag();
  const w = woodShop(bag, CAT_FOLK.grey!);
  const root = new Group(); root.name = 'wood-cat';
  const { body, legs, tail, neck, head, jaw, eyes, ears } = catSkeleton(root);

  boxMesh(body, w.box(0.36, 0.33, 0.68, 0.12), [0, 0.02, -0.03]);
  const leg = spindle(bag, 0.14, 0.042), shin = spindle(bag, 0.105, 0.036);
  const peg = bag.geo(new CylinderGeometry(0.026, 0.026, 0.04, 12));
  for (const [k, l] of Object.entries(legs)) {
    const side = k.endsWith('l') ? -1 : 1;
    put(l.hip, peg, w.dot, [side * 0.015, 0, 0], [0, 0, Math.PI / 2]);
    put(l.hip, leg, w.wood);
    put(l.knee, bag.geo(new SphereGeometry(0.032, 12, 9)), w.paint);
    put(l.knee, shin, w.wood);
    put(l.paw, bag.geo(new SphereGeometry(1, 14, 10)), w.trim, [0, -0.025, 0.015], [0, 0, 0], [0.042, 0.032, 0.055]);
  }
  tail.forEach((segment, i) => put(segment, bag.geo(new SphereGeometry(0.04 - i * 0.0035, 14, 10)), [w.paint, w.trim][i % 2]!, [0, 0.036, 0]));
  put(neck, bag.geo(new CylinderGeometry(0.085, 0.1, 0.14, 14)), w.wood, [0, 0.06, 0.01], [0.3, 0, 0]);
  put(neck, bag.geo(new CylinderGeometry(0.104, 0.104, 0.032, 16)), w.paint, [0, 0.025, 0.0], [0.3, 0, 0]);

  // A wide, flat-faced head with triangular block ears and painted whiskers.
  head.position.set(0, 0.22, 0.06);
  boxMesh(head, { geometry: bag.geo(new RoundedBoxGeometry(0.3, 0.22, 0.22, 3, 0.07)), materials: w.wood }, [0, 0, 0]);
  boxMesh(head, { geometry: bag.geo(new RoundedBoxGeometry(0.12, 0.07, 0.07, 2, 0.03)), materials: w.wood }, [0, -0.055, 0.11]);
  put(head, hull([[-0.022, -0.02, 0.15], [0.022, -0.02, 0.15], [0, -0.042, 0.148], [0, -0.03, 0.14]]), w.paint);
  for (const side of [-1, 1]) for (const lift of [0.0, -0.016]) put(head, bag.geo(new CylinderGeometry(0.003, 0.003, 0.07, 4)), w.ink, [side * 0.09, -0.05 + lift, 0.111], [0, 0, side * (Math.PI / 2 - lift * 10)]);
  // Painted forehead stripes.
  for (const x of [-0.03, 0, 0.03]) put(head, bag.geo(new CylinderGeometry(0.006, 0.006, 0.05, 4)), w.paint, [x, 0.07, 0.111], [Math.PI / 2, 0, 0], [1, 1, 0.3]);
  jaw.position.set(0, -0.09, 0.08);
  boxMesh(jaw, { geometry: bag.geo(new RoundedBoxGeometry(0.1, 0.035, 0.08, 2, 0.015)), materials: w.wood }, [0, 0, 0.04]);
  const tongue = put(jaw, bag.geo(new SphereGeometry(1, 12, 8)), w.red, [0, 0.012, 0.065], [0, 0, 0], [0.025, 0.008, 0.05]);
  const lids = eyes.map((eye, i) => {
    const side = i ? 1 : -1;
    eye.position.set(side * 0.07, 0.02, 0.112);
    put(eye, bag.geo(new CylinderGeometry(0.032, 0.032, 0.004, 18)), w.dot, [0, 0, 0], [Math.PI / 2, 0, 0], [1, 1, 0.8]);
    put(eye, bag.geo(new CylinderGeometry(0.008, 0.008, 0.004, 10)), w.ink, [0, 0, 0.003], [Math.PI / 2, 0, 0], [1, 1, 3.2]);
    for (const a of [0.55, 1.0, 1.45]) put(eye, bag.geo(new CylinderGeometry(0.003, 0.003, 0.018, 4)), w.ink, [side * Math.cos(a) * 0.037, Math.sin(a) * 0.037, 0.002], [Math.PI / 2, 0, side * (a - Math.PI / 2)]);
    const lid = put(head, bag.geo(new CylinderGeometry(0.004, 0.004, 0.06, 4)), w.ink, [side * 0.07, 0.015, 0.113], [0, 0, Math.PI / 2]);
    lid.visible = false;
    return lid;
  });
  ears.forEach((ear, i) => {
    const side = i ? 1 : -1;
    ear.position.set(side * 0.1, 0.1, -0.02);
    put(ear, hull([[-0.05, 0, 0.035], [0.05, 0, 0.035], [-0.05, 0, -0.035], [0.05, 0, -0.035], [side * 0.01, 0.13, 0.012], [side * 0.01, 0.13, -0.012]]), w.wood, [0, 0, 0], [0, 0, side * -0.2]);
    put(ear, hull([[-0.03, 0.01, 0.038], [0.03, 0.01, 0.038], [side * 0.007, 0.09, 0.02]]), w.paint, [0, 0, 0], [0, 0, side * -0.2]);
  });

  const shadow = contactShadow(bag, root, 1.05, 1.2);
  const sockets = { nose: joint(head, 0, -0.03, 0.16), mouth: joint(jaw, 0, -0.01, 0.07), pawL: joint(legs.fl.paw, 0, -0.035, 0.06), pawR: joint(legs.fr.paw, 0, -0.035, 0.06) };
  return {
    kind: 'cat', bodyY: 0.34, height: 0.98,
    root, body, neck, head, jaw, tongue, eyes, lids, ears, tail, legs, shadow, sockets,
    paint(settings) { w.repaint(CAT_FOLK[settings.catCoat ?? 'grey'] ?? CAT_FOLK.grey!); },
    dispose() { root.removeFromParent(); bag.dispose(); },
  };
}
