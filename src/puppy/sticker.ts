import {
  BackSide, CanvasTexture, CapsuleGeometry, Color, Float32BufferAttribute, Group, Mesh, MeshBasicMaterial, PlaneGeometry, Quaternion, ShaderMaterial,
  TorusGeometry, Vector3, type BufferGeometry, type Material, type Object3D,
} from 'three';

/**
 * The drawing kit behind the companions' sticker look: a kawaii drawing in 3D.
 *
 * - Flat fills with one soft shadow band, lit from the screen's top left whichever
 *   way the character faces, so it reads like a drawing, not a lit object.
 * - A dark-brown outline of constant pixel width round every part: the part drawn
 *   again from behind, pushed out along its normals (an inverted hull).
 * - Faces drawn onto the surfaces: features stuck flat on the curve they sit on.
 * - One sculpted body with its markings (bib, belly, stripes) painted on as crisp fills.
 *
 * No textures or model files: a few shaders and primitives, so the whole thing is
 * code and costs no more to draw than the previous companions.
 */

export const LINE = '#5e3a22';
type V3 = [number, number, number];

/** Tracks every geometry, material and texture a character makes, so dispose() frees them all. */
export class Bag {
  private readonly geometries: BufferGeometry[] = [];
  private readonly materials: Material[] = [];
  private readonly textures: CanvasTexture[] = [];
  geo<T extends BufferGeometry>(geometry: T): T { this.geometries.push(geometry); return geometry; }
  mat<T extends Material>(material: T): T { this.materials.push(material); return material; }
  tex(texture: CanvasTexture): CanvasTexture { this.textures.push(texture); return texture; }
  dispose(): void { for (const g of this.geometries) g.dispose(); for (const m of this.materials) m.dispose(); for (const t of this.textures) t.dispose(); }
}

export const joint = (parent: Object3D, x = 0, y = 0, z = 0): Group => { const g = new Group(); g.position.set(x, y, z); parent.add(g); return g; };

export function put(parent: Object3D, geometry: BufferGeometry, material: Material, p: V3 = [0, 0, 0], r: V3 = [0, 0, 0], s: V3 | number = 1): Mesh {
  const mesh = new Mesh(geometry, material);
  mesh.position.set(...p); mesh.rotation.set(...r);
  if (typeof s === 'number') mesh.scale.setScalar(s); else mesh.scale.set(...s);
  parent.add(mesh);
  return mesh;
}

/**
 * Draws a flat feature onto the front of an ellipsoid (centre c, radii r) at (x, y):
 * just off the surface, turned to face along its normal, then spun by `spin`.
 */
export function stick(parent: Object3D, geometry: BufferGeometry, material: Material, c: V3, r: V3, x: number, y: number, lift = 0.004, spin = 0, scale: V3 | number = 1): Mesh {
  const u = (x - c[0]) / r[0], v = (y - c[1]) / r[1], w = Math.sqrt(Math.max(0.0001, 1 - u * u - v * v));
  const z = c[2] + r[2] * w;
  const n = new Vector3(u / r[0], v / r[1], w / r[2]).normalize();
  const mesh = put(parent, geometry, material, [x + n.x * lift, y + n.y * lift, z + n.z * lift], [0, 0, 0], scale);
  mesh.quaternion.setFromUnitVectors(new Vector3(0, 0, 1), n).multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), spin));
  return mesh;
}

/** A stroke drawn on the face: a thin arc, opening downwards. */
export function arc(bag: Bag, radius: number, sweep: number, thickness = 0.0075): BufferGeometry {
  const g = bag.geo(new TorusGeometry(radius, thickness, 6, 20, sweep));
  g.rotateZ(Math.PI / 2 - sweep / 2 + Math.PI);
  return g;
}

const LIGHT = new Vector3(-0.45, 0.7, 0.55).normalize();
const SHADE = 'float d = dot(normalize(vN), light); float k = mix(shade, 1.0, smoothstep(-0.12, 0.08, d));';

export type Fill = ShaderMaterial & { uniforms: { color: { value: Color } } };

/** Flat colour with one soft shadow band. */
export function toon(bag: Bag, color: string, shadow = 0.84): Fill {
  return bag.mat(new ShaderMaterial({
    uniforms: { color: { value: new Color(color) }, shade: { value: shadow }, light: { value: LIGHT } },
    vertexShader: 'varying vec3 vN; void main(){ vN = normalize(normalMatrix * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform vec3 color; uniform float shade; uniform vec3 light; varying vec3 vN; void main(){ ${SHADE} gl_FragColor = linearToOutputTexel(vec4(color * k, 1.0)); }`,
  })) as Fill;
}

export type PaintedFill = Fill & { uniforms: { second: { value: Color }; third: { value: Color } } };

/** A body's fill with painted markings: a second colour (bib, belly) and a third (stripes), snapped to crisp edges. */
export function painted(bag: Bag, base: string, second: string, third = base, shadow = 0.84): PaintedFill {
  return bag.mat(new ShaderMaterial({
    uniforms: { color: { value: new Color(base) }, second: { value: new Color(second) }, third: { value: new Color(third) }, shade: { value: shadow }, light: { value: LIGHT } },
    vertexShader: 'attribute vec2 paint; varying vec2 vPaint; varying vec3 vN; void main(){ vPaint = paint; vN = normalize(normalMatrix * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform vec3 color; uniform vec3 second; uniform vec3 third; uniform float shade; uniform vec3 light; varying vec2 vPaint; varying vec3 vN;
      void main(){ vec3 c = mix(color, third, step(0.5, vPaint.y)); c = mix(c, second, step(0.5, vPaint.x)); ${SHADE} gl_FragColor = linearToOutputTexel(vec4(c * k, 1.0)); }`,
  })) as PaintedFill;
}

/** Ink for drawn-on features: unshaded, and nudged towards the camera so stacked features never fight for depth. */
export function ink(bag: Bag, color: string, layer = 1): Fill {
  return bag.mat(new ShaderMaterial({
    polygonOffset: true, polygonOffsetFactor: -2 * layer, polygonOffsetUnits: -4 * layer,
    uniforms: { color: { value: new Color(color) } },
    vertexShader: 'void main(){ gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform vec3 color; void main(){ gl_FragColor = linearToOutputTexel(vec4(color, 1.0)); }',
  })) as Fill;
}

/** The outline material: back faces pushed out by `px` drawing-buffer pixels. */
function outline(bag: Bag, px: number): ShaderMaterial {
  return bag.mat(new ShaderMaterial({
    uniforms: { color: { value: new Color(LINE) }, px: { value: px }, height: { value: 600 } },
    side: BackSide,
    vertexShader: `uniform float px; uniform float height;
      void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); vec3 n = normalize(normalMatrix * normal);
        float perPixel = 2.0 * -mv.z / (projectionMatrix[1][1] * height);
        mv.xyz += normalize(vec3(n.xy, n.z * 0.3)) * px * perPixel; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: 'uniform vec3 color; void main(){ gl_FragColor = linearToOutputTexel(vec4(color, 1.0)); }',
  }));
}

/** Parts with outlines: `part` adds a mesh and its outline; `lines` sets the outline width for the current drawing size. */
export function outliner(bag: Bag) {
  const line = outline(bag, 4), thin = outline(bag, 2.6);
  const part = (parent: Object3D, geometry: BufferGeometry, material: Material, p?: V3, r?: V3, s?: V3 | number, weight: 'line' | 'thin' | 'none' = 'line'): Mesh => {
    const mesh = put(parent, geometry, material, p, r, s);
    if (weight !== 'none') { const edge = new Mesh(geometry, weight === 'line' ? line : thin); edge.renderOrder = -1; mesh.add(edge); }
    return mesh;
  };
  /** Drawing-buffer height and the main line's width in drawing-buffer pixels; thin lines are about two thirds of it. */
  const lines = (height: number, px: number): void => {
    for (const [material, k] of [[line, 1], [thin, 0.65]] as const) { material.uniforms.height!.value = Math.max(1, height); material.uniforms.px!.value = px * k; }
  };
  return { part, lines };
}

const smooth = (a: number, b: number, x: number): number => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/**
 * One sculpted torso along z: a rounded chest, fuller haunches, a soft belly, with
 * the bib, belly and any stripes painted on (the `paint` attribute the painted fill reads).
 * Each marking is stored as a smooth inside-ness, so its drawn edge is a clean curve.
 */
export function torso(bag: Bag, radius: number, length: number, opts: { haunch: number; chest: number; bib: number; stripes?: number[] }): BufferGeometry {
  const g = bag.geo(new CapsuleGeometry(radius, length, 14, 36));
  g.rotateX(Math.PI / 2);
  const p = g.attributes.position!, count = p.count, half = length / 2 + radius;
  for (let i = 0; i < count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const rear = smooth(0.1, -0.85, z / half), front = smooth(0.1, 0.85, z / half);
    x *= 1 + opts.haunch * rear * (0.6 + 0.4 * smooth(0.6, -0.6, y / radius));
    y *= 1 + opts.haunch * 0.35 * rear;
    if (y < 0) y *= 1 + 0.08 * (1 - Math.abs(z / half));
    z += opts.chest * front * radius * smooth(-0.4, 0.6, y / radius);
    p.setXYZ(i, x, y, z);
  }
  g.computeVertexNormals();
  const n = g.attributes.normal!, paint = new Float32Array(count * 2);
  const inside = (v: number): number => Math.min(1, Math.max(0, 0.5 + 0.5 * v));
  for (let i = 0; i < count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), nx = n.getX(i), ny = n.getY(i), nz = n.getZ(i);
    const width = opts.bib * radius * (0.55 + 0.45 * smooth(-0.9, 0.5, y / radius));
    const bib = inside(Math.min((width - Math.abs(x)) / 0.025, (radius * 0.62 - y) / 0.03, (nz - 0.2) / 0.12));
    const belly = inside(Math.min((-ny - 0.55) / 0.12, (0.5 - Math.abs(nx)) / 0.15, (z + half * 0.55) / 0.04));
    const stripe = opts.stripes ? inside(Math.max(...opts.stripes.map((band) => Math.min((0.06 * (0.3 + ny) - Math.abs(z / half - band)) / 0.012, (ny - 0.15) / 0.08)))) : 0;
    paint[i * 2] = Math.max(bib, belly); paint[i * 2 + 1] = stripe;
  }
  g.setAttribute('paint', new Float32BufferAttribute(paint, 2));
  return g;
}

/** A thin capsule stroke for whiskers, toe lines and blush. */
export const stroke = (bag: Bag, radius: number, length: number): BufferGeometry => bag.geo(new CapsuleGeometry(radius, length, 3, 8));

/** A soft round shadow on the felt. */
export function contactShadow(bag: Bag, root: Object3D, width: number, depth: number): Mesh {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const context = canvas.getContext('2d');
  if (context) {
    const gradient = context.createRadialGradient(64, 64, 4, 64, 64, 62);
    gradient.addColorStop(0, 'rgba(0,0,0,0.55)'); gradient.addColorStop(0.55, 'rgba(0,0,0,0.25)'); gradient.addColorStop(1, 'rgba(0,0,0,0)');
    context.fillStyle = gradient; context.fillRect(0, 0, 128, 128);
  }
  const shadow = new Mesh(bag.geo(new PlaneGeometry(width, depth)), bag.mat(new MeshBasicMaterial({ map: bag.tex(new CanvasTexture(canvas)), transparent: true, depthWrite: false })));
  shadow.rotation.x = -Math.PI / 2; shadow.position.y = 0.002; shadow.renderOrder = -1;
  root.add(shadow);
  return shadow;
}

/** Relative luminance of a colour, to pick ink that shows on it. */
export function lightness(hex: string): number {
  const c = new Color(hex);
  return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
}

export type { V3 };
