import { BufferAttribute, BufferGeometry, CanvasTexture, Euler, Group, LinearMipmapLinearFilter, Matrix4, Mesh, MeshStandardMaterial, Quaternion, SRGBColorSpace, Vector3, type Scene, type Texture } from 'three';
import type { CardIdentity } from '../../types';
import { swap } from '../world/surfaces';
import { FACE, paintBack, paintFace } from './faces';

/** Half as big again as life, like the table they lie on, so the board reads from your chair. */
export const CARD = { width: 0.094, height: 0.1315, thickness: 0.00055 } as const;
const COLUMNS = 6, ROWS = 14;

/** A thin sheet with rounded corners, split into a face and a back, fine enough to bend. */
function sheet(): BufferGeometry {
  const points: number[] = [], normals: number[] = [], uvs: number[] = [], index: number[] = [], { width: w, height: h, thickness: t } = CARD, r = 0.0046, geometry = new BufferGeometry();
  // Pull the grid's outer corners in along the rounded outline.
  const place = (u: number, v: number): [number, number] => {
    let x = (u - 0.5) * w, y = (v - 0.5) * h; const cx = w / 2 - r, cy = h / 2 - r, ox = Math.abs(x) - cx, oy = Math.abs(y) - cy;
    if (ox > 0 && oy > 0) { const l = Math.hypot(ox, oy), k = Math.max(ox, oy) / Math.max(l, 1e-6); x = Math.sign(x) * (cx + ox * k); y = Math.sign(y) * (cy + oy * k); }
    return [x, y];
  };
  const cuts = (n: number, size: number): number[] => { const edge = r / size; return [0, edge * 0.3, edge, ...Array.from({ length: n - 1 }, (_, i) => edge + ((i + 1) / n) * (1 - 2 * edge)), 1 - edge, 1 - edge * 0.3, 1]; };
  const us = cuts(COLUMNS, w), vs = cuts(ROWS, h);
  for (const side of [1, -1]) {
    const base = points.length / 3, start = index.length;
    for (const v of vs) for (const u of us) { const [x, y] = place(u, v); points.push(x, y, (side * t) / 2); normals.push(0, 0, side); uvs.push(side > 0 ? u : 1 - u, 1 - v); }
    for (let j = 0; j < vs.length - 1; j++) for (let i = 0; i < us.length - 1; i++) { const a = base + j * us.length + i, b = a + 1, c = a + us.length, d = c + 1; index.push(...(side > 0 ? [a, b, d, a, d, c] : [a, d, b, a, c, d])); }
    geometry.addGroup(start, index.length - start, side > 0 ? 0 : 1);
  }
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(points), 3)); geometry.setAttribute('normal', new BufferAttribute(new Float32Array(normals), 3)); geometry.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2)); geometry.setIndex(index);
  geometry.computeBoundingSphere();
  return geometry;
}

/** Curl the card around a horizontal line: x = how far up from the bottom the fold sits (0–1), y = angle at the free end. */
const BEND = /* glsl */`
uniform vec2 uCurl;
void salonCurl( inout vec3 p, inout vec3 n ) {
  if ( abs( uCurl.y ) < 0.001 ) return;
  float h = ${CARD.height.toFixed(4)}, from = ( uCurl.x - 0.5 ) * h, len = max( h * ( 1.0 - uCurl.x ), 0.001 ), s = p.y - from; if ( s <= 0.0 ) return;
  float a = uCurl.y * clamp( s / len, 0.0, 1.0 ), radius = len / uCurl.y; float z = p.z;
  p.y = from + sin( a ) * radius - sin( a ) * z; p.z = ( 1.0 - cos( a ) ) * radius + cos( a ) * z;
  n = vec3( n.x, n.y * cos( a ) - n.z * sin( a ), n.y * sin( a ) + n.z * cos( a ) );
}`;

export class CardStock {
  readonly geometry = sheet();
  private readonly back: MeshStandardMaterial;
  private readonly blank: MeshStandardMaterial;
  private readonly faces = new Map<string, { material: MeshStandardMaterial; texture: Texture; used: number }>();
  private clock = 0;
  fourColour = false;

  constructor(private readonly document: Document, private readonly anisotropy: number) {
    this.back = this.material(this.print(paintBack)); this.blank = this.material(this.print((pen) => { pen.fillStyle = '#f5f0e4'; pen.fillRect(0, 0, FACE.width, FACE.height); }, 8));
  }
  private print(paint: (pen: CanvasRenderingContext2D) => void, shrink = 1): Texture {
    const canvas = this.document.createElement('canvas'); canvas.width = FACE.width / shrink; canvas.height = Math.round(FACE.height / shrink);
    const pen = canvas.getContext('2d')!; pen.scale(1 / shrink, 1 / shrink); paint(pen);
    const texture = new CanvasTexture(canvas); texture.colorSpace = SRGBColorSpace; texture.flipY = false; texture.anisotropy = this.anisotropy; texture.minFilter = LinearMipmapLinearFilter;
    return texture;
  }
  private material(map: Texture): MeshStandardMaterial {
    const material = new MeshStandardMaterial({ map, color: 0xc4c4c4, roughness: 0.46, metalness: 0, envMapIntensity: 0.7, emissiveMap: map, emissive: 0xffffff, emissiveIntensity: 0 }), curl = { value: { x: 0, y: 0 } }, glow = { value: 0 };
    material.userData.glow = glow;
    material.userData.curl = curl;
    material.onBeforeCompile = (shader) => {
      shader.uniforms.uCurl = curl; shader.uniforms.uGlow = glow;
      shader.fragmentShader = swap(swap(shader.fragmentShader, '#include <common>', '#include <common>\nuniform float uGlow;'), '#include <emissivemap_fragment>', 'totalEmissiveRadiance = texture2D( emissiveMap, vEmissiveMapUv ).rgb * uGlow;');
      shader.vertexShader = swap(swap(swap(shader.vertexShader, '#include <common>', `#include <common>\n${BEND}`), '#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nvec3 salonP = position; salonCurl( salonP, objectNormal );'), '#include <begin_vertex>', 'vec3 transformed = salonP;');
    };
    material.customProgramCacheKey = () => 'salon-card';
    return material;
  }
  /** The printed face for a card, or a blank while nobody is entitled to see it. */
  face(card: CardIdentity | undefined): MeshStandardMaterial {
    if (!card) return this.blank;
    const key = `${card.rank}${card.suit}${this.fourColour ? 4 : 2}`; let found = this.faces.get(key);
    if (!found) {
      const texture = this.print((pen) => paintFace(pen, card, this.fourColour)); found = { material: this.material(texture), texture, used: 0 }; this.faces.set(key, found);
      // Keep a couple of hands' worth on the card and let the oldest go.
      if (this.faces.size > 26) { const [oldest, entry] = [...this.faces].reduce((a, b) => (a[1].used <= b[1].used ? a : b)); if (oldest !== key) { this.faces.delete(oldest); entry.texture.dispose(); entry.material.dispose(); } }
    }
    found.used = ++this.clock;
    return found.material;
  }
  get backing(): MeshStandardMaterial { return this.back; }
  dispose(): void { this.geometry.dispose(); for (const material of [this.back, this.blank]) { material.map?.dispose(); material.dispose(); } for (const { material, texture } of this.faces.values()) { texture.dispose(); material.dispose(); } this.faces.clear(); }
}

export interface Pose { position: Vector3; rotation: Quaternion }
const scratch = new Matrix4(), tilt = new Euler();

/** One card in the room. Its face is only ever what the page itself is showing. */
export class Card {
  readonly mesh: Mesh<BufferGeometry, MeshStandardMaterial[]>;
  identity: CardIdentity | undefined;
  /** Fold line (0–1 up the card) and how far the free end is bent, in radians. */
  readonly curl = { x: 0, y: 0 };
  /** Light bounced up into a card you are lifting to look at. */
  glow = 0;
  constructor(private readonly stock: CardStock, scene: Scene | Group) {
    this.mesh = new Mesh(stock.geometry, [stock.face(undefined), stock.backing]); this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.mesh.onBeforeRender = (_renderer, _scene, _camera, _geometry, material) => { const { curl, glow } = (material as MeshStandardMaterial).userData as { curl: { value: { x: number; y: number } }; glow: { value: number } }; if (curl.value.x !== this.curl.x || curl.value.y !== this.curl.y || glow.value !== this.glow) { curl.value.x = this.curl.x; curl.value.y = this.curl.y; glow.value = this.glow; (material as MeshStandardMaterial & { uniformsNeedUpdate: boolean }).uniformsNeedUpdate = true; } };
    scene.add(this.mesh);
  }
  show(identity: CardIdentity | undefined): void { if (identity === this.identity) return; this.identity = identity; this.mesh.material = [this.stock.face(identity), this.stock.backing]; }
  repaint(): void { this.mesh.material = [this.stock.face(this.identity), this.stock.backing]; }
  place(pose: Pose): void { this.home.position.copy(pose.position); this.home.rotation.copy(pose.rotation); this.mesh.position.copy(pose.position); this.mesh.quaternion.copy(pose.rotation); }
  private readonly home: Pose = { position: new Vector3(), rotation: new Quaternion() };
  private raised = false;
  /** Bring the card up off the cloth into your hands: 0 is where it lies, 1 is `held`. The near edge leads. */
  raise(amount: number, held: Pose): void {
    if (amount < 0.001) { if (this.raised) { this.raised = false; this.curl.x = this.curl.y = this.glow = 0; this.mesh.position.copy(this.home.position); this.mesh.quaternion.copy(this.home.rotation); } return; }
    this.raised = true; const turn = Math.min(1, Math.max(0, amount * 1.08)), up = amount * amount * (3 - 2 * amount);
    this.mesh.position.lerpVectors(this.home.position, held.position, up); this.mesh.position.y += Math.sin(turn * Math.PI) * 0.022; this.mesh.quaternion.slerpQuaternions(this.home.rotation, held.rotation, turn);
    this.curl.x = 0.2; this.curl.y = -Math.sin(turn * Math.PI) * 0.75 - amount * 0.1; this.glow = amount * 0.3;
  }
  /** Community cards are printed larger still: everyone has to read them. */
  size(scale: number): void { this.mesh.scale.set(scale, scale, 1); }
  remove(): void { this.mesh.removeFromParent(); }
}

/**
 * Lying on the cloth at (x, z), its top edge pointing away from whoever `turn` belongs to.
 * `flip` runs from 0 (face down) to 1 (face up), turning over the card's long side.
 */
export function lying(x: number, z: number, turn: number, flip: number, height: number, into: Pose = { position: new Vector3(), rotation: new Quaternion() }): Pose {
  const angle = (1 - flip) * Math.PI;
  into.rotation.setFromRotationMatrix(scratch.makeRotationFromEuler(tilt.set(0, turn, 0, 'YXZ'))).multiply(QUARTER).multiply(new Quaternion().setFromAxisAngle(UP, angle));
  into.position.set(x, height + CARD.thickness + Math.sin(angle) * CARD.width * 0.5, z);
  return into;
}
const UP = new Vector3(0, 1, 0), QUARTER = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -Math.PI / 2);
