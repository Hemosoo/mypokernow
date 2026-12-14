/**
 * Shared bits for the companion redesign prototypes. Every design keeps the live
 * rig's joint layout (the same hierarchy and joint positions as src/puppy/model.ts
 * and cat-model.ts), so applyPose, the gait and every trick drive it unchanged.
 * Only what hangs off the joints differs.
 */
import {
  BufferGeometry, CanvasTexture, Float32BufferAttribute, Group, Mesh, MeshBasicMaterial, Object3D, PlaneGeometry, Vector3, type Material,
} from 'three';
import { ConvexGeometry } from 'three/examples/jsm/geometries/ConvexGeometry.js';
import type { Leg, PuppyRig } from '../../src/puppy/model';

export type { Leg, PuppyRig };

export class Bag {
  geometries: BufferGeometry[] = []; materials: Material[] = []; textures: CanvasTexture[] = [];
  geo<T extends BufferGeometry>(g: T): T { this.geometries.push(g); return g; }
  mat<T extends Material>(m: T): T { this.materials.push(m); return m; }
  tex(t: CanvasTexture): CanvasTexture { this.textures.push(t); return t; }
  dispose(): void { for (const g of this.geometries) g.dispose(); for (const m of this.materials) m.dispose(); for (const t of this.textures) t.dispose(); }
}

export const joint = (parent: Object3D, x = 0, y = 0, z = 0): Group => { const g = new Group(); g.position.set(x, y, z); parent.add(g); return g; };
export function put(parent: Object3D, geometry: BufferGeometry, material: Material, p: [number, number, number] = [0, 0, 0], r: [number, number, number] = [0, 0, 0], s: [number, number, number] | number = 1): Mesh {
  const m = new Mesh(geometry, material);
  m.position.set(...p); m.rotation.set(...r);
  if (typeof s === 'number') m.scale.setScalar(s); else m.scale.set(...s);
  parent.add(m);
  return m;
}

/** A faceted solid: the convex hull of the given points, flat-shaded. */
export function hull(points: [number, number, number][]): BufferGeometry {
  const g = new ConvexGeometry(points.map((p) => new Vector3(...p)));
  return g.toNonIndexed ? g.toNonIndexed() : g;
}
/** A ring of n points around the z axis (an ellipse rx × ry) at depth z, turned by `twist`. */
export function ring(n: number, rx: number, ry: number, z: number, y = 0, twist = 0): [number, number, number][] {
  return Array.from({ length: n }, (_, i) => { const a = twist + (i / n) * Math.PI * 2; return [Math.cos(a) * rx, y + Math.sin(a) * ry, z] as [number, number, number]; });
}
/** The same ring standing on the y axis (a horizontal slice at height y). */
export function ringY(n: number, rx: number, rz: number, y: number, z = 0, twist = 0): [number, number, number][] {
  return Array.from({ length: n }, (_, i) => { const a = twist + (i / n) * Math.PI * 2; return [Math.cos(a) * rx, y, z + Math.sin(a) * rz] as [number, number, number]; });
}

/** Gives every triangle its own colour from a list, by facing: folded-paper shading. */
export function faceTints(geometry: BufferGeometry, tint: (normal: Vector3, index: number) => [number, number, number]): BufferGeometry {
  const g = geometry.index ? geometry.toNonIndexed() : geometry;
  g.computeVertexNormals();
  const n = g.attributes.normal!, count = g.attributes.position!.count, colors = new Float32Array(count * 3), v = new Vector3();
  for (let i = 0; i < count; i += 3) {
    v.set(n.getX(i), n.getY(i), n.getZ(i));
    const c = tint(v, i / 3);
    for (let k = 0; k < 3; k++) colors.set(c, (i + k) * 3);
  }
  g.setAttribute('color', new Float32BufferAttribute(colors, 3));
  return g;
}

export function contactShadow(bag: Bag, root: Object3D, w = 1.2, d = 1.3): Mesh {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const c = canvas.getContext('2d')!;
  const gradient = c.createRadialGradient(64, 64, 4, 64, 64, 62);
  gradient.addColorStop(0, 'rgba(0,0,0,0.55)'); gradient.addColorStop(0.55, 'rgba(0,0,0,0.25)'); gradient.addColorStop(1, 'rgba(0,0,0,0)');
  c.fillStyle = gradient; c.fillRect(0, 0, 128, 128);
  const shadow = new Mesh(bag.geo(new PlaneGeometry(w, d)), bag.mat(new MeshBasicMaterial({ map: bag.tex(new CanvasTexture(canvas)), transparent: true, depthWrite: false })));
  shadow.rotation.x = -Math.PI / 2; shadow.position.y = 0.002; shadow.renderOrder = -1;
  root.add(shadow);
  return shadow;
}

export function canvasTexture(bag: Bag, size: number, draw: (c: CanvasRenderingContext2D, size: number) => void): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  draw(canvas.getContext('2d')!, size);
  const t = bag.tex(new CanvasTexture(canvas));
  t.colorSpace = 'srgb';
  t.anisotropy = 4;
  return t;
}

/**
 * The live dog's skeleton: hips at 0.44, hip→knee 0.16, knee→paw 0.135, a
 * five-joint tail, the neck and head where model.ts puts them.
 */
export function dogSkeleton(root: Group) {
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
  for (let i = 0; i < 5; i++) { const s = joint(parent, 0, i ? 0.06 : 0, i ? -0.012 : 0); tail.push(s); parent = s; }
  const neck = joint(body, 0, 0.17, 0.26);
  const head = joint(neck, 0, 0.27, 0.06);
  const jaw = joint(head, 0, -0.16, 0.2);
  const eyes = [-1, 1].map((side) => joint(head, side * 0.13, 0.035, 0.265));
  const ears = [-1, 1].map((side) => joint(head, side * 0.24, 0.19, -0.03));
  return { body, legs, tail, neck, head, jaw, eyes, ears };
}

/** The live cat's skeleton: hips at 0.34, hip→knee 0.13, knee→paw 0.10, a seven-joint tail. */
export function catSkeleton(root: Group) {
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
  for (let i = 0; i < 7; i++) { const s = joint(parent, 0, i ? 0.072 : 0, i ? -0.003 : 0); tail.push(s); parent = s; }
  const neck = joint(body, 0, 0.15, 0.25);
  const head = joint(neck, 0, 0.26, 0.05);
  const jaw = joint(head, 0, -0.135, 0.19);
  const eyes = [-1, 1].map((side) => joint(head, side * 0.122, 0.025, 0.232));
  const ears = [-1, 1].map((side) => joint(head, side * 0.18, 0.18, -0.02));
  return { body, legs, tail, neck, head, jaw, eyes, ears };
}
