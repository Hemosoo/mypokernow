/**
 * Sticker: the companion drawn like a kawaii sticker, in 3D. Flat fills with one
 * soft shadow band, always lit from the viewer's top left as in a drawing, and a
 * thick dark-brown outline of constant pixel width round every part (an inverted
 * hull). Cream muzzle and bib, small dark eyes with one highlight, little brows,
 * hatched blush, an open smiling mouth. Same skeleton as the live companions.
 */
import {
  CapsuleGeometry, CircleGeometry, Color, Float32BufferAttribute, Group, Mesh, ShaderMaterial, SphereGeometry, TorusGeometry, Vector2, Vector3, BackSide, ConeGeometry,
  type BufferGeometry, type Material, type Object3D,
} from 'three';
import { Quaternion } from 'three';
import { Bag, catSkeleton, contactShadow, dogSkeleton, joint, put, type PuppyRig } from './kit';

type V3 = [number, number, number];
/**
 * Draws a flat feature onto the front of an ellipsoid (centre c, radii r) at (x, y):
 * placed just off the surface and turned to face along its normal, then spun by `spin`.
 */
function stick(parent: Object3D, geometry: BufferGeometry, material: Material, c: V3, r: V3, x: number, y: number, lift = 0.004, spin = 0, scale: V3 | number = 1): Mesh {
  const u = (x - c[0]) / r[0], v = (y - c[1]) / r[1], w = Math.sqrt(Math.max(0.0001, 1 - u * u - v * v));
  const z = c[2] + r[2] * w;
  const n = new Vector3(u / r[0], v / r[1], w / r[2]).normalize();
  const m = put(parent, geometry, material, [x + n.x * lift, y + n.y * lift, z + n.z * lift], [0, 0, 0], scale);
  m.quaternion.setFromUnitVectors(new Vector3(0, 0, 1), n).multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), spin));
  return m;
}

const LINE = '#5e3a22';

/** Flat colour, one soft shadow band. Light comes from the camera's top left, so it reads like a drawing from any angle. */
function toon(bag: Bag, color: string, shadow = 0.84): ShaderMaterial {
  return bag.mat(new ShaderMaterial({
    uniforms: { color: { value: new Color(color) }, shade: { value: shadow }, light: { value: new Vector3(-0.45, 0.7, 0.55).normalize() } },
    vertexShader: 'varying vec3 vN; void main(){ vN = normalize(normalMatrix * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform vec3 color; uniform float shade; uniform vec3 light; varying vec3 vN; void main(){ float d = dot(normalize(vN), light); float k = mix(shade, 1.0, smoothstep(-0.12, 0.08, d)); gl_FragColor = linearToOutputTexel(vec4(color * k, 1.0)); }',
  }));
}

/**
 * Toon shading for a body with painted markings: each vertex carries how much of the
 * second colour (cream bib and belly) and third colour (stripes) it wears, and the
 * fragment snaps those to crisp edges, like fills in a drawing.
 */
function paintedToon(bag: Bag, base: string, second: string, third = base, shadow = 0.84): ShaderMaterial {
  return bag.mat(new ShaderMaterial({
    uniforms: { color: { value: new Color(base) }, second: { value: new Color(second) }, third: { value: new Color(third) }, shade: { value: shadow }, light: { value: new Vector3(-0.45, 0.7, 0.55).normalize() } },
    vertexShader: 'attribute vec2 paint; varying vec2 vPaint; varying vec3 vN; void main(){ vPaint = paint; vN = normalize(normalMatrix * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform vec3 color; uniform vec3 second; uniform vec3 third; uniform float shade; uniform vec3 light; varying vec2 vPaint; varying vec3 vN;
      void main(){ vec3 c = mix(color, third, step(0.5, vPaint.y)); c = mix(c, second, step(0.5, vPaint.x));
        float d = dot(normalize(vN), light); float k = mix(shade, 1.0, smoothstep(-0.12, 0.08, d)); gl_FragColor = linearToOutputTexel(vec4(c * k, 1.0)); }`,
  }));
}

/**
 * One sculpted torso instead of a capsule with patches stuck on: a rounded chest,
 * fuller haunches, a soft belly, and the bib, belly and stripes painted on.
 */
function torso(bag: Bag, radius: number, length: number, opts: { haunch: number; chest: number; bib: number; stripes?: number[] }): BufferGeometry {
  const g = bag.geo(new CapsuleGeometry(radius, length, 14, 36));
  g.rotateX(Math.PI / 2);
  const p = g.attributes.position!, count = p.count;
  const smooth = (a: number, b: number, x: number): number => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const half = length / 2 + radius;
  for (let i = 0; i < count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const rear = smooth(0.1, -0.85, z / half), front = smooth(0.1, 0.85, z / half);
    // Haunches swell out and down at the back; the chest rounds out at the front; the belly sags a touch.
    x *= 1 + opts.haunch * rear * (0.6 + 0.4 * smooth(0.6, -0.6, y / radius));
    y *= 1 + opts.haunch * 0.35 * rear;
    if (y < 0) y *= 1 + 0.08 * (1 - Math.abs(z / half));
    z += opts.chest * front * radius * smooth(-0.4, 0.6, y / radius);
    p.setXYZ(i, x, y, z);
  }
  g.computeVertexNormals();
  const n = g.attributes.normal!, paint = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), nx = n.getX(i), ny = n.getY(i), nz = n.getZ(i);
    // Each marking is a smooth inside-ness (above 0.5 inside), so the drawn edge follows a clean curve, not the triangles.
    const clamp = (v: number): number => Math.min(1, Math.max(0, 0.5 + 0.5 * v));
    // Bib: a rounded shield down the front of the chest, narrowing towards the belly.
    const width = opts.bib * radius * (0.55 + 0.45 * smooth(-0.9, 0.5, y / radius));
    const bib = clamp(Math.min((width - Math.abs(x)) / 0.025, (radius * 0.62 - y) / 0.03, (nz - 0.2) / 0.12));
    // Belly: the underside, between the legs.
    const belly = clamp(Math.min((-ny - 0.55) / 0.12, (0.5 - Math.abs(nx)) / 0.15, (z + half * 0.55) / 0.04));
    // Stripes: bands over the back that taper away down the flanks.
    const stripe = opts.stripes ? clamp(Math.max(...opts.stripes.map((band) => Math.min((0.06 * (0.3 + ny) - Math.abs(z / half - band)) / 0.012, (ny - 0.15) / 0.08)))) : 0;
    paint[i * 2] = Math.max(bib, belly); paint[i * 2 + 1] = stripe;
  }
  g.setAttribute('paint', new Float32BufferAttribute(paint, 2));
  return g;
}

/** The outline: the part drawn again from behind, pushed out along its normals by a fixed number of screen pixels. */
function outline(bag: Bag, px: number): ShaderMaterial {
  return bag.mat(new ShaderMaterial({
    uniforms: { color: { value: new Color(LINE) }, px: { value: px }, viewport: { value: new Vector2(1, 600) } },
    side: BackSide,
    vertexShader: `uniform float px; uniform vec2 viewport;
      void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); vec3 n = normalize(normalMatrix * normal);
        float perPixel = 2.0 * -mv.z / (projectionMatrix[1][1] * viewport.y);
        mv.xyz += normalize(vec3(n.xy, n.z * 0.3)) * px * perPixel; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: 'uniform vec3 color; void main(){ gl_FragColor = linearToOutputTexel(vec4(color, 1.0)); }',
  }));
}

function studio(bag: Bag) {
  const line = outline(bag, 7), thin = outline(bag, 4.5);
  /** A part with its outline. */
  const part = (parent: Object3D, geometry: BufferGeometry, material: Material, p?: [number, number, number], r?: [number, number, number], s?: [number, number, number] | number, weight: 'line' | 'thin' | 'none' = 'line'): Mesh => {
    const m = put(parent, geometry, material, p, r, s);
    if (weight !== 'none') { const o = new Mesh(geometry, weight === 'line' ? line : thin); o.renderOrder = -1; m.add(o); }
    return m;
  };
  const flat = (color: string, layer = 1) => bag.mat(new ShaderMaterial({
    polygonOffset: true, polygonOffsetFactor: -2 * layer, polygonOffsetUnits: -4 * layer,
    uniforms: { color: { value: new Color(color) } },
    vertexShader: 'void main(){ gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform vec3 color; void main(){ gl_FragColor = linearToOutputTexel(vec4(color, 1.0)); }',
  }));
  const setViewport = (height: number): void => { for (const m of [line, thin]) (m.uniforms.viewport!.value as Vector2).set(1, height); };
  return { part, flat, setViewport };
}

/** A stroke drawn on the face: a thin dark arc. */
function arc(bag: Bag, radius: number, sweep: number, thickness = 0.0075): BufferGeometry {
  const g = bag.geo(new TorusGeometry(radius, thickness, 6, 20, sweep));
  g.rotateZ(Math.PI / 2 - sweep / 2 + Math.PI);
  return g;
}

const DOG = { fur: '#eab27c', cream: '#fde7c2', ear: '#b2774a', eye: '#5e3a22', nose: '#5a3420', blush: '#f08a78', tongue: '#f29b8c', mouth: '#5e3a22', collar: '#d8475f' };
const DOG_COATS: Record<string, Partial<typeof DOG>> = {
  golden: {}, chocolate: { fur: '#9a6440', ear: '#6a3e24', cream: '#f2dcc0' }, cream: { fur: '#f3dcb6', ear: '#d29f68', cream: '#fff6e6' },
  midnight: { fur: '#4a4240', ear: '#2c2624', cream: '#e8ddd0' }, silver: { fur: '#c9ccd2', ear: '#8a8e96', cream: '#f7f6f2' },
};

export function buildToonDog(): PuppyRig & { face(pose: { mouth: number; tongue: number }): void; viewport(h: number): void } {
  const bag = new Bag();
  const { part, flat, setViewport } = studio(bag);
  const c = { ...DOG };
  const fur = toon(bag, c.fur), cream = toon(bag, c.cream, 0.9), ear = toon(bag, c.ear, 0.8), dark = flat(c.eye), shine = flat('#fff6df', 3), blush = flat(c.blush), tongueMat = flat(c.tongue, 3), collar = toon(bag, c.collar);
  const sphere = bag.geo(new SphereGeometry(1, 26, 18));
  const root = new Group(); root.name = 'sticker-dog';
  const { body, legs, tail, neck, head, jaw, eyes, ears } = dogSkeleton(root);

  // A soft pear of a body, cream bib down the chest.
  const coat = paintedToon(bag, c.fur, c.cream);
  part(body, torso(bag, 0.25, 0.3, { haunch: 0.16, chest: 0.12, bib: 0.62 }), coat, [0, 0.04, -0.03], [0, 0, 0], [1, 1, 0.95]);

  // Plain round legs with cream paw tips and two toe lines.
  const thigh = bag.geo(new CapsuleGeometry(0.078, 0.11, 6, 16)), hindThigh = bag.geo(new CapsuleGeometry(0.09, 0.1, 6, 16)), shin = bag.geo(new CapsuleGeometry(0.068, 0.08, 6, 16)), toe = bag.geo(new CapsuleGeometry(0.006, 0.03, 3, 6));
  for (const [k, leg] of Object.entries(legs)) {
    const hind = k.startsWith('b');
    part(leg.hip, hind ? hindThigh : thigh, fur, [0, -0.075, 0]);
    part(leg.knee, shin, fur, [0, -0.05, 0]);
    part(leg.paw, sphere, cream, [0, -0.005, 0.02], [0, 0, 0], [0.085, 0.06, 0.105]);
    for (const x of [-0.022, 0.022]) stick(leg.paw, toe, dark, [0, -0.005, 0.02], [0.085, 0.06, 0.105], x, 0.0, 0.002);
  }

  // A darker tail curving up.
  tail.forEach((segment, i) => part(segment, bag.geo(new CapsuleGeometry(0.058 - i * 0.006, 0.05, 6, 14)), ear, [0, 0.035, 0], undefined, undefined, 'line'));

  // A slim collar.
  part(neck, bag.geo(new TorusGeometry(0.165, 0.026, 10, 32)), collar, [0, 0.03, 0], [Math.PI / 2 - 0.35, 0, 0], 1, 'thin');

  // The big round head, a cream muzzle, the face drawn on.
  head.position.set(0, 0.27, 0.06);
  const HEAD: [V3, V3] = [[0, 0, 0], [0.36, 0.33, 0.33]], MUZZLE: [V3, V3] = [[0, -0.12, 0.21], [0.19, 0.14, 0.14]];
  part(head, sphere, fur, HEAD[0], [0, 0, 0], HEAD[1]);
  part(head, sphere, cream, MUZZLE[0], [0, 0, 0], MUZZLE[1], 'none');
  stick(head, sphere, dark, ...MUZZLE, 0, -0.07, 0.0, 0, [0.055, 0.04, 0.03]); // nose
  // Nose, a short line, then the open smile: a dark D with a pink tongue and upturned corners.
  stick(head, bag.geo(new CapsuleGeometry(0.008, 0.02, 3, 6)), dark, ...MUZZLE, 0, -0.105, 0.002);
  const mouth = new Group(); head.add(mouth);
  const lips = stick(mouth, bag.geo(new CircleGeometry(0.06, 24, Math.PI, Math.PI)), dark, ...MUZZLE, 0, -0.125, 0.003, 0, [1, 0.95, 1]);
  // The tongue lies on the mouth itself, in its plane, at the bottom of the D.
  const tongue = put(lips, bag.geo(new CircleGeometry(0.036, 20, Math.PI, Math.PI)), tongueMat, [0, -0.026, 0.0015], [0, 0, 0], [1, 0.85, 1]);
  const tongueAt = tongue.position.clone();
  for (const side of [-1, 1]) stick(mouth, arc(bag, 0.016, Math.PI * 0.7, 0.007), dark, ...MUZZLE, side * 0.07, -0.118, 0.003, side * 0.9);
  jaw.position.set(0, -0.15, 0.24);
  // Eyes: dark brown with a single cream highlight; asleep, two downward arcs.
  const eyeShape = bag.geo(new SphereGeometry(1, 20, 14));
  eyes.forEach((eye, i) => {
    const side = i ? 1 : -1;
    eye.position.set(side * 0.125, 0.0, 0);
    stick(eye, eyeShape, dark, [-side * 0.125, 0, 0], HEAD[1], 0, 0, 0, 0, [0.058, 0.066, 0.022]);
    stick(eye, eyeShape, shine, [-side * 0.125, 0, 0], HEAD[1], 0.017, 0.026, 0.014, 0, [0.017, 0.019, 0.008]);
  });
  const lids = [-1, 1].map((side) => { const lid = stick(head, arc(bag, 0.04, Math.PI * 0.8, 0.011), dark, ...HEAD, side * 0.125, -0.005, 0.006, Math.PI); lid.visible = false; return lid; });
  // Brows: two little arcs.
  for (const side of [-1, 1]) stick(head, arc(bag, 0.032, Math.PI * 0.55, 0.009), dark, ...HEAD, side * 0.13, 0.1, 0.004, Math.PI, [1, 0.75, 1]);
  // Blush: three short slanted strokes on each cheek.
  const stroke = bag.geo(new CapsuleGeometry(0.009, 0.034, 3, 8));
  for (const side of [-1, 1]) for (const k of [-1, 0, 1]) stick(head, stroke, blush, ...HEAD, side * (0.225 + k * 0.026), -0.085, 0.004, side * 0.45);
  // Long floppy ears, darker, hanging beside the cheeks.
  ears.forEach((e, i) => {
    const side = i ? 1 : -1;
    e.position.set(side * 0.26, 0.17, -0.02);
    const flap = part(e, sphere, ear, [side * 0.05, -0.17, 0.02], [0.08, 0, side * 0.3], [0.085, 0.24, 0.14]);
    void flap;
    e.rotation.z = side * 0.2;
  });

  const shadow = contactShadow(bag, root);
  const sockets = { nose: joint(head, 0, -0.06, 0.39), mouth: joint(jaw, 0, -0.01, 0.12), pawL: joint(legs.fl.paw, 0, -0.05, 0.08), pawR: joint(legs.fr.paw, 0, -0.05, 0.08) };
  const paints = { fur, cream, ear };
  return {
    kind: 'puppy', bodyY: 0.44, height: 1.32,
    root, body, neck, head, jaw, tongue, eyes, lids, ears, tail, legs, shadow, sockets,
    // Kawaii mouths open by growing, not by dropping a jaw: the smile is open a little at rest.
    face(pose) { const open = 0.8 + pose.mouth * 0.5; lips.scale.set(1 + pose.mouth * 0.15, 0.95 * open, 1); tongue.visible = true; tongue.position.copy(tongueAt); tongue.scale.set(0.9, 0.7 + pose.tongue * 0.35, 1); },
    viewport: setViewport,
    paint(settings) {
      const next = { ...DOG, ...(DOG_COATS[settings.coat ?? 'golden'] ?? {}) };
      paints.fur.uniforms.color!.value.set(next.fur); paints.cream.uniforms.color!.value.set(next.cream); paints.ear.uniforms.color!.value.set(next.ear); coat.uniforms.color!.value.set(next.fur); coat.uniforms.second!.value.set(next.cream);
    },
    dispose() { root.removeFromParent(); bag.dispose(); },
  };
}

const CAT = { fur: '#a7abb4', stripe: '#6f737c', cream: '#f6f1e8', pink: '#f2a5a8', eye: '#5e3a22', blush: '#f08a78', collar: '#3f6fd8' };

export function buildToonCat(): PuppyRig & { face(pose: { mouth: number; tongue: number }): void; viewport(h: number): void } {
  const bag = new Bag();
  const { part, flat, setViewport } = studio(bag);
  const fur = toon(bag, CAT.fur), stripe = toon(bag, CAT.stripe), cream = toon(bag, CAT.cream, 0.9), pink = toon(bag, CAT.pink, 0.9), dark = flat(CAT.eye), shine = flat('#fff6df', 3), blush = flat(CAT.blush), collar = toon(bag, CAT.collar);
  const sphere = bag.geo(new SphereGeometry(1, 26, 18));
  const root = new Group(); root.name = 'sticker-cat';
  const { body, legs, tail, neck, head, jaw, eyes, ears } = catSkeleton(root);

  // One soft body with a cream bib and belly and three tabby stripes painted across the back.
  const coat = paintedToon(bag, CAT.fur, CAT.cream, CAT.stripe);
  part(body, torso(bag, 0.205, 0.26, { haunch: 0.16, chest: 0.1, bib: 0.55, stripes: [0.12, -0.18, -0.46, -0.72] }), coat, [0, 0.04, -0.03]);

  const thigh = bag.geo(new CapsuleGeometry(0.062, 0.08, 6, 16)), hindThigh = bag.geo(new CapsuleGeometry(0.074, 0.07, 6, 16)), shin = bag.geo(new CapsuleGeometry(0.056, 0.05, 6, 16)), toe = bag.geo(new CapsuleGeometry(0.005, 0.022, 3, 6));
  for (const [k, leg] of Object.entries(legs)) {
    part(leg.hip, k.startsWith('b') ? hindThigh : thigh, fur, [0, -0.06, 0]);
    part(leg.knee, shin, fur, [0, -0.04, 0]);
    part(leg.paw, sphere, cream, [0, 0, 0.012], [0, 0, 0], [0.072, 0.05, 0.088]);
    for (const x of [-0.018, 0.018]) stick(leg.paw, toe, dark, [0, 0, 0.012], [0.072, 0.05, 0.088], x, 0.0, 0.002);
  }
  tail.forEach((segment, i) => part(segment, bag.geo(new CapsuleGeometry(0.05 - i * 0.003, 0.06, 6, 14)), i % 2 ? stripe : fur, [0, 0.04, 0]));
  part(neck, bag.geo(new TorusGeometry(0.14, 0.022, 10, 32)), collar, [0, 0.03, 0], [Math.PI / 2 - 0.35, 0, 0], 1, 'thin');

  head.position.set(0, 0.26, 0.05);
  const HEAD: [V3, V3] = [[0, 0, 0], [0.33, 0.29, 0.3]];
  part(head, sphere, fur, HEAD[0], [0, 0, 0], HEAD[1]);
  const PADS: [V3, V3][] = [-1, 1].map((side) => [[side * 0.05, -0.105, 0.225], [0.075, 0.058, 0.06]]);
  for (const [cc, rr] of PADS) part(head, sphere, cream, cc, [0, 0, 0], rr, 'none');
  for (const x of [-0.05, 0, 0.05]) stick(head, bag.geo(new CapsuleGeometry(0.013, 0.055, 3, 8)), stripe, ...HEAD, x, 0.2, 0.002);
  stick(head, sphere, pink, ...HEAD, 0, -0.06, -0.004, 0, [0.03, 0.022, 0.016]);
  const smile = arc(bag, 0.022, Math.PI * 0.95, 0.007);
  for (const side of [-1, 1]) stick(head, smile, dark, ...PADS[side < 0 ? 0 : 1]!, side * 0.024, -0.1, 0.002);
  const whisker = bag.geo(new CapsuleGeometry(0.004, 0.06, 3, 6));
  for (const side of [-1, 1]) for (const k of [-1, 0, 1]) stick(head, whisker, dark, ...HEAD, side * 0.25, -0.095 + k * 0.022, 0.003, Math.PI / 2 + side * k * 0.15);
  const eyeShape = bag.geo(new SphereGeometry(1, 20, 14));
  eyes.forEach((eye, i) => {
    const side = i ? 1 : -1;
    eye.position.set(side * 0.11, 0.0, 0);
    stick(eye, eyeShape, dark, [-side * 0.11, 0, 0], HEAD[1], 0, 0, 0, 0, [0.054, 0.062, 0.02]);
    stick(eye, eyeShape, shine, [-side * 0.11, 0, 0], HEAD[1], 0.016, 0.024, 0.012, 0, [0.016, 0.018, 0.008]);
  });
  const lids = [-1, 1].map((side) => { const lid = stick(head, arc(bag, 0.038, Math.PI * 0.8, 0.01), dark, ...HEAD, side * 0.11, -0.005, 0.006, Math.PI); lid.visible = false; return lid; });
  const stroke = bag.geo(new CapsuleGeometry(0.008, 0.03, 3, 8));
  for (const side of [-1, 1]) for (const k of [-1, 0, 1]) stick(head, stroke, blush, ...HEAD, side * (0.19 + k * 0.024), -0.06, 0.004, side * 0.45);
  jaw.position.set(0, -0.13, 0.215);
  const mouth = joint(jaw, 0, -0.005, 0.07);
  put(mouth, bag.geo(new SphereGeometry(1, 20, 12, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2)), dark, [0, 0.01, 0], [0.5, 0, 0], [0.04, 0.036, 0.016]);
  const tongue = put(mouth, bag.geo(new SphereGeometry(1, 16, 10)), pink, [0, -0.015, 0.008], [0.5, 0, 0], [0.024, 0.018, 0.015]);
  // Pointed ears, pink inside.
  const earCone = bag.geo(new ConeGeometry(0.11, 0.19, 24, 2)), innerCone = bag.geo(new ConeGeometry(0.065, 0.12, 20, 1));
  ears.forEach((e, i) => {
    const side = i ? 1 : -1;
    e.position.set(side * 0.18, 0.17, -0.02);
    part(e, earCone, fur, [0, 0.075, 0], [-0.1, 0, side * -0.35], [1, 1, 0.55]);
    put(e, innerCone, pink, [side * -0.01, 0.065, 0.035], [-0.1, 0, side * -0.35], [1, 1, 0.3]);
  });

  const shadow = contactShadow(bag, root, 1.05, 1.2);
  const sockets = { nose: joint(head, 0, -0.07, 0.32), mouth: joint(jaw, 0, -0.01, 0.1), pawL: joint(legs.fl.paw, 0, -0.035, 0.06), pawR: joint(legs.fr.paw, 0, -0.035, 0.06) };
  return {
    kind: 'cat', bodyY: 0.34, height: 1.18,
    root, body, neck, head, jaw, tongue, eyes, lids, ears, tail, legs, shadow, sockets,
    face(pose) { const open = 0.25 + pose.mouth * 0.9; mouth.scale.set(1, open, 1); tongue.visible = pose.mouth > 0.15; tongue.position.z = 0.008; tongue.scale.z = 0.015; },
    viewport: setViewport,
    paint() { /* concept: the grey tabby only */ },
    dispose() { root.removeFromParent(); bag.dispose(); },
  };
}
