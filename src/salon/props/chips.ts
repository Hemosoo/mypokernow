import { BufferAttribute, BufferGeometry, CanvasTexture, DynamicDrawUsage, InstancedBufferAttribute, InstancedMesh, Matrix4, MeshStandardMaterial, Quaternion, SRGBColorSpace, Vector3, type Scene } from 'three';
import { columns, piles, VALUES, type Pile } from '../game/chips';
import { swap } from '../world/surfaces';

export const CHIP = { radius: 0.0245, thickness: 0.0042 } as const;
const CELL = 256, SIDE = 32, GRID = 4, ATLAS = CELL * GRID, TALL = ATLAS + SIDE * 16;
/** Body, edge spots, inlay, ink: one livery per value, following casino habit where there is one. */
const LIVERY: [string, string, string, string][] = [
  ['#8d8f94', '#f1ede2', '#eee7d6', '#33353a'], ['#7fb2c9', '#f4efe2', '#f0ead9', '#1c4a5e'], ['#d58a9a', '#fdf6ea', '#f6ecdd', '#6b2233'], ['#e9e3d3', '#2b4c86', '#fbf6ea', '#27406e'],
  ['#a51d26', '#f3e6c8', '#f5e9d0', '#7c0f17'], ['#1d6b3f', '#f0e7cc', '#f2ead2', '#0f4425'], ['#17171a', '#e6d7b0', '#e9dcbb', '#17171a'], ['#5a2b80', '#ecd9a4', '#efe2bf', '#40185f'],
  ['#d99a1f', '#3a2208', '#f8ecca', '#6b430a'], ['#c25a1c', '#fbe9c6', '#f7e8c9', '#6e2d08'], ['#1b3a78', '#e8c56e', '#ecdcae', '#12285a'], ['#7a1230', '#e8c56e', '#ecdcae', '#5a0a20'],
  ['#0d4a45', '#e8c56e', '#ecdcae', '#07332f'], ['#0c0c0e', '#e8c56e', '#d9b356', '#0c0c0e'],
];
const label = (value: number): string => (value >= 1e6 ? `${value / 1e6}M` : value >= 1000 ? `${value / 1000}K` : value < 1 ? `${Math.round(value * 100)}¢` : String(value));

function atlas(document: Document): CanvasTexture {
  const canvas = document.createElement('canvas'); canvas.width = ATLAS; canvas.height = TALL;
  const pen = canvas.getContext('2d')!;
  LIVERY.forEach(([body, spot, inlay, ink], kind) => {
    const x = (kind % GRID) * CELL + CELL / 2, y = Math.floor(kind / GRID) * CELL + CELL / 2, r = CELL / 2;
    const ring = (radius: number, fill?: string, stroke?: string, width = 1): void => { pen.beginPath(); pen.arc(0, 0, radius, 0, Math.PI * 2); if (fill) { pen.fillStyle = fill; pen.fill(); } if (stroke) { pen.strokeStyle = stroke; pen.lineWidth = width; pen.stroke(); } };
    pen.save(); pen.translate(x, y); pen.fillStyle = body; pen.fillRect(-r, -r, CELL, CELL);
    for (let i = 0; i < 8; i++) {
      pen.save(); pen.rotate((i * Math.PI) / 4); pen.fillStyle = spot; pen.beginPath(); pen.moveTo(-23, -r - 4); pen.lineTo(23, -r - 4); pen.lineTo(17, -r + 38); pen.lineTo(-17, -r + 38); pen.fill();
      pen.fillStyle = body; pen.fillRect(-4, -r - 4, 8, 44); pen.rotate(Math.PI / 8); pen.fillStyle = spot; pen.globalAlpha = 0.75; pen.beginPath(); pen.moveTo(0, -r + 13); pen.lineTo(6, -r + 21); pen.lineTo(0, -r + 29); pen.lineTo(-6, -r + 21); pen.fill(); pen.restore();
    }
    ring(r - 45, undefined, 'rgba(0,0,0,.35)', 5); ring(r - 48, inlay); ring(r - 53, undefined, ink, 2.4); ring(r - 58, undefined, ink, 0.9);
    for (let i = 0; i < 40; i++) { pen.save(); pen.rotate((i * Math.PI) / 20); pen.fillStyle = ink; pen.globalAlpha = 0.5; pen.fillRect(-0.7, -(r - 60), 1.4, i % 2 ? 5 : 9); pen.restore(); }
    const text = label(VALUES[kind]!); pen.fillStyle = ink; pen.textAlign = 'center'; pen.textBaseline = 'middle'; pen.font = `800 ${text.length > 3 ? 38 : text.length > 2 ? 48 : 60}px Georgia, "Times New Roman", serif`; pen.fillText(text, 0, 5);
    pen.restore();
    // The rim: body colour with the same eight spots, and the faint line between two pressed halves.
    const top = ATLAS + kind * SIDE; pen.fillStyle = body; pen.fillRect(0, top, ATLAS, SIDE); pen.fillStyle = spot;
    for (let i = 0; i < 9; i++) { const at = (i / 8) * ATLAS; pen.fillRect(at - 24, top, 18, SIDE); pen.fillRect(at + 6, top, 18, SIDE); }
    const shade = pen.createLinearGradient(0, top, 0, top + SIDE); shade.addColorStop(0, 'rgba(0,0,0,.5)'); shade.addColorStop(0.22, 'rgba(0,0,0,0)'); shade.addColorStop(0.78, 'rgba(0,0,0,0)'); shade.addColorStop(1, 'rgba(0,0,0,.6)'); pen.fillStyle = shade; pen.fillRect(0, top, ATLAS, SIDE);
  });
  const texture = new CanvasTexture(canvas); texture.colorSpace = SRGBColorSpace; texture.flipY = false;
  return texture;
}

function disc(): BufferGeometry {
  const segments = 24, { radius: r, thickness: t } = CHIP, bevel = 0.0007, points: number[] = [], normals: number[] = [], uvs: number[] = [], parts: number[] = [], index: number[] = [];
  const add = (x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, v: number, part: number): number => { points.push(x, y, z); normals.push(nx, ny, nz); uvs.push(u, v); parts.push(part); return points.length / 3 - 1; };
  for (const side of [1, -1]) {
    const centre = add(0, side > 0 ? t : 0, 0, 0, side, 0, 0.5, 0.5, 0), ring: number[] = [];
    for (let i = 0; i <= segments; i++) { const a = (i / segments) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), k = (r - bevel) / r; ring.push(add(c * (r - bevel), side > 0 ? t : 0, s * (r - bevel), 0, side, 0, 0.5 + c * 0.5 * k * 0.985, 0.5 + side * s * 0.5 * k * 0.985, 0)); }
    for (let i = 0; i < segments; i++) index.push(...(side > 0 ? [centre, ring[i + 1]!, ring[i]!] : [centre, ring[i]!, ring[i + 1]!]));
  }
  const rows: number[][] = [];
  for (const [y, radius, ny, v] of [[0, r - bevel, -0.7, 1], [bevel, r, -0.15, 0.84], [t - bevel, r, 0.15, 0.16], [t, r - bevel, 0.7, 0]] as const) { const row: number[] = []; for (let i = 0; i <= segments; i++) { const a = (i / segments) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), h = Math.sqrt(1 - ny * ny); row.push(add(c * radius, y, s * radius, c * h, ny, s * h, i / segments, v, 1)); } rows.push(row); }
  for (let j = 0; j < rows.length - 1; j++) for (let i = 0; i < segments; i++) index.push(rows[j]![i]!, rows[j + 1]![i]!, rows[j + 1]![i + 1]!, rows[j]![i]!, rows[j + 1]![i + 1]!, rows[j]![i + 1]!);
  const geometry = new BufferGeometry(); geometry.setAttribute('position', new BufferAttribute(new Float32Array(points), 3)); geometry.setAttribute('normal', new BufferAttribute(new Float32Array(normals), 3)); geometry.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2)); geometry.setAttribute('part', new BufferAttribute(new Float32Array(parts), 1)); geometry.setIndex(index);
  return geometry;
}

export interface ChipPose { kind: number; x: number; y: number; z: number; spin: number; tiltX: number; tiltZ: number }
/** Chips on the move together: one offset for the group, and each chip may trail a little. */
export interface Flight { chips: ChipPose[]; move(progress: number, chip: ChipPose, index: number, into: ChipPose): void; progress: number }
export interface Ground { x: number; z: number; turn: number }
const hash = (n: number): number => { const s = Math.sin(n * 127.1 + 31.7) * 43758.5453; return s - Math.floor(s); };

/** Every chip in the room, drawn in one call. Piles are named; flights come and go. */
export class ChipField {
  static readonly CAPACITY = 1400;
  private readonly mesh: InstancedMesh;
  private readonly kinds: InstancedBufferAttribute;
  private readonly standing = new Map<string, ChipPose[]>();
  private readonly flights = new Set<Flight>();
  private readonly material: MeshStandardMaterial;
  private dirty = true;

  constructor(document: Document, scene: Scene, private readonly surface: number, anisotropy: number) {
    const geometry = disc(), map = atlas(document); map.anisotropy = anisotropy;
    this.kinds = new InstancedBufferAttribute(new Float32Array(ChipField.CAPACITY), 1); this.kinds.setUsage(DynamicDrawUsage); geometry.setAttribute('kind', this.kinds);
    this.material = new MeshStandardMaterial({ map, color: 0xd6d6d6, roughness: 0.42, metalness: 0 });
    this.material.onBeforeCompile = (shader) => {
      shader.vertexShader = swap(swap(shader.vertexShader, '#include <common>', '#include <common>\nattribute float kind; attribute float part;'), '#include <uv_vertex>',
        `#include <uv_vertex>\nvMapUv = part < 0.5 ? ( vec2( mod( kind, 4.0 ), floor( kind / 4.0 ) ) + 0.004 + uv * 0.992 ) * vec2( ${(CELL / ATLAS).toFixed(6)}, ${(CELL / TALL).toFixed(6)} ) : vec2( uv.x, ( ${ATLAS.toFixed(1)} + ( kind + 0.06 + uv.y * 0.88 ) * ${SIDE.toFixed(1)} ) / ${TALL.toFixed(1)} );`);
    };
    this.mesh = new InstancedMesh(geometry, this.material, ChipField.CAPACITY); this.mesh.instanceMatrix.setUsage(DynamicDrawUsage); this.mesh.castShadow = this.mesh.receiveShadow = true; this.mesh.frustumCulled = false; this.mesh.count = 0;
    scene.add(this.mesh);
  }

  /** Lay chips out in neat columns on the ground, two deep, the way a player keeps them. */
  arrange(found: Pile[], ground: Ground, height = 15, across = 4): ChipPose[] {
    const pitch = CHIP.radius * 2.09, stacks = columns(found, height), c = Math.cos(ground.turn), s = Math.sin(ground.turn), chips: ChipPose[] = [];
    stacks.forEach((stack, column) => {
      const row = Math.floor(column / across), inRow = Math.min(across, stacks.length - row * across), u = ((column % across) - (inRow - 1) / 2) * pitch + (row % 2 ? pitch * 0.5 : 0), v = -row * pitch * 0.88, seed = Math.round((ground.x + 3) * 97 + (ground.z + 3) * 31) + column * 53;
      const lx = u + (hash(seed) - 0.5) * 0.0022, lz = v + (hash(seed + 1) - 0.5) * 0.0022;
      for (let i = 0; i < stack.count; i++) { const j = seed + i * 7, a = lx + (hash(j) - 0.5) * 0.0011, b = lz + (hash(j + 1) - 0.5) * 0.0011; chips.push({ kind: stack.kind, x: ground.x + a * c + b * s, y: this.surface + i * (CHIP.thickness + 0.00004), z: ground.z - a * s + b * c, spin: hash(j + 2) * 6.283, tiltX: 0, tiltZ: 0 }); }
    });
    return chips;
  }
  /** A loose heap: how a pot looks after bets have been pushed into it. */
  heap(found: Pile[], ground: Ground): ChipPose[] {
    const stacks = columns(found, 7), chips: ChipPose[] = [];
    stacks.forEach((stack, column) => {
      const a = column * 2.39996 + 0.4, r = CHIP.radius * 1.28 * Math.sqrt(column) * 1.18, cx = ground.x + Math.cos(a) * r * 1.5, cz = ground.z + Math.sin(a) * r * 0.92;
      let lean = 0; for (let i = 0; i < stack.count; i++) { const j = column * 41 + i * 5; lean += (hash(j) - 0.5) * 0.0021; chips.push({ kind: stack.kind, x: cx + lean + (hash(j + 1) - 0.5) * 0.0036, y: this.surface + i * (CHIP.thickness + 0.0001), z: cz + lean * 0.6 + (hash(j + 2) - 0.5) * 0.0036, spin: hash(j + 3) * 6.283, tiltX: 0, tiltZ: 0 }); }
    });
    return chips;
  }
  set(name: string, chips: ChipPose[]): void { if (chips.length) this.standing.set(name, chips); else this.standing.delete(name); this.dirty = true; }
  get(name: string): ChipPose[] { return this.standing.get(name) ?? []; }
  names(): string[] { return [...this.standing.keys()]; }
  launch(flight: Flight): Flight { this.flights.add(flight); this.dirty = true; return flight; }
  land(flight: Flight): void { this.flights.delete(flight); this.dirty = true; }
  clear(): void { this.standing.clear(); this.flights.clear(); this.dirty = true; }
  get count(): number { return this.mesh.count; }

  update(): void {
    if (!this.dirty && this.flights.size === 0) return;
    let n = 0;
    const put = (chip: ChipPose): void => {
      if (n >= ChipField.CAPACITY) return;
      spin.setFromAxisAngle(UP, chip.spin); if (chip.tiltX || chip.tiltZ) spin.premultiply(lean.setFromAxisAngle(axis.set(chip.tiltX, 0, chip.tiltZ).normalize(), Math.hypot(chip.tiltX, chip.tiltZ)));
      this.mesh.setMatrixAt(n, matrix.compose(place.set(chip.x, chip.y, chip.z), spin, ONE)); this.kinds.setX(n, chip.kind); n++;
    };
    for (const chips of this.standing.values()) for (const chip of chips) put(chip);
    for (const flight of this.flights) flight.chips.forEach((chip, index) => { Object.assign(moving, chip); flight.move(flight.progress, chip, index, moving); put(moving); });
    this.mesh.count = n; this.mesh.instanceMatrix.needsUpdate = true; this.kinds.needsUpdate = true; this.dirty = this.flights.size > 0;
  }
  dispose(): void { this.mesh.geometry.dispose(); this.material.map?.dispose(); this.material.dispose(); this.mesh.dispose(); this.mesh.removeFromParent(); }
}
const spin = new Quaternion(), lean = new Quaternion(), UP = new Vector3(0, 1, 0), ONE = new Vector3(1, 1, 1), place = new Vector3(), axis = new Vector3(), matrix = new Matrix4(), moving: ChipPose = { kind: 0, x: 0, y: 0, z: 0, spin: 0, tiltX: 0, tiltZ: 0 };
export { piles };
