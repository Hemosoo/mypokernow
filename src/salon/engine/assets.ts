import { BufferAttribute, BufferGeometry, LinearFilter, LinearMipmapLinearFilter, Mesh, MeshBasicMaterial, NoColorSpace, RepeatWrapping, SRGBColorSpace, Texture, type Material, type Object3D } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

/** What art/salon/pack.py writes: every surface, light scale and seat, in one file. */
export interface SurfaceSpec {
  tex?: string; nor?: string; color?: [number, number, number] | null; tint?: [number, number, number]; size?: number | null; norsize?: number;
  rough?: number; metal?: number; coat?: number; sheen?: [number, number, number]; emit?: [number, number, number]; power?: number;
  mono?: boolean; noarm?: boolean; /** Lacquered: the grain is under the polish, not on it. */ smooth?: boolean; glass?: boolean; bottle?: boolean;
}
export interface ModelSpec { map?: string; nor?: string; arm?: string; alpha?: string; double?: boolean; color?: number[]; emissive?: number[]; roughnessFactor?: number; metallicFactor?: number }
export interface Station { x: number; z: number; nx: number; nz: number }
export interface SalonManifest {
  light: Record<string, number>;
  materials: Record<string, SurfaceSpec>;
  models: Record<string, ModelSpec>;
  table: { a: number; b: number; n: number; top: number };
  lamp: [number, number, number][];
  /** Chair 0 is yours; the rest go round to your left. */
  seats: Station[];
  dealer: Station;
}

/** Shipped meshes hold small integers; widen them to floats before moving vertices around. */
export function widen(geometry: BufferGeometry): BufferGeometry {
  for (const [name, attribute] of Object.entries(geometry.attributes)) {
    if (attribute.array instanceof Float32Array && !('isInterleavedBufferAttribute' in attribute)) continue;
    const wide = new Float32Array(attribute.count * attribute.itemSize);
    for (let i = 0; i < attribute.count; i++) for (let k = 0; k < attribute.itemSize; k++) wide[i * attribute.itemSize + k] = attribute.getComponent(i, k);
    geometry.setAttribute(name, new BufferAttribute(wide, attribute.itemSize));
  }
  return geometry;
}

/**
 * Loads and owns everything on the GPU. Files come from the extension itself and are
 * decoded from bytes with createImageBitmap, so nothing depends on what the page allows
 * its own images to load. Disposing the set frees all of it.
 */
export class Assets {
  private readonly textures = new Map<string, Promise<Texture>>();
  private readonly owned = new Set<{ dispose(): void }>();
  private readonly gltf = new GLTFLoader();
  private started = 0;
  private finished = 0;
  private disposed = false;
  anisotropy = 4;

  constructor(private readonly base: string, private readonly onProgress?: (share: number) => void) {}

  own<T extends { dispose(): void }>(thing: T): T { if (this.disposed) thing.dispose(); else this.owned.add(thing); return thing; }

  private async track<T>(work: Promise<T>): Promise<T> {
    this.started++;
    try { return await work; } finally { this.finished++; this.onProgress?.(this.finished / this.started); }
  }

  private async bytes(path: string): Promise<Response> {
    const response = await fetch(`${this.base}/${path}`);
    if (!response.ok) throw new Error(`Salon file ${path}: ${response.status}`);
    return response;
  }

  manifest(): Promise<SalonManifest> { return this.track(this.bytes('salon.json').then((response) => response.json() as Promise<SalonManifest>)); }

  /** `light` maps are data and must not be mipmapped across their islands. */
  texture(name: string, kind: 'colour' | 'data' | 'light' = 'colour', { folder = 'tex', size = 0 } = {}): Promise<Texture> {
    const key = `${folder}/${name}:${kind}:${size}`;
    let found = this.textures.get(key);
    if (!found) {
      found = this.track((async () => {
        const blob = await (await this.bytes(`${folder}/${name}.webp`)).blob();
        const bitmap = await createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none', ...(size ? { resizeWidth: size, resizeHeight: size, resizeQuality: 'high' as const } : {}) });
        const texture = this.own(new Texture(bitmap as unknown as HTMLImageElement));
        texture.flipY = false;
        texture.colorSpace = kind === 'colour' ? SRGBColorSpace : NoColorSpace;
        if (kind === 'light') { texture.generateMipmaps = false; texture.minFilter = LinearFilter; texture.channel = 1; }
        else { texture.wrapS = texture.wrapT = RepeatWrapping; texture.minFilter = LinearMipmapLinearFilter; texture.anisotropy = this.anisotropy; }
        texture.needsUpdate = true;
        // The bitmap is only needed until its first upload.
        texture.onUpdate = () => { bitmap.close(); texture.onUpdate = null as never; };
        return texture;
      })());
      this.textures.set(key, found);
    }
    return found;
  }

  /** Meshes only: surfaces are assigned by material name from the manifest. */
  async meshes(name: string): Promise<{ mesh: Mesh<BufferGeometry, Material>; surface: string }[]> {
    const buffer = await this.track(this.bytes(`${name}.glb`).then((response) => response.arrayBuffer()));
    const scene = (await this.gltf.parseAsync(buffer, '')).scene;
    const found: { mesh: Mesh<BufferGeometry, Material>; surface: string }[] = [];
    scene.updateMatrixWorld(true);
    scene.traverse((object: Object3D) => {
      const mesh = object as Mesh<BufferGeometry, Material>;
      if (!mesh.isMesh) return;
      const surface = mesh.material.name;
      mesh.material.dispose();
      mesh.material = new MeshBasicMaterial();
      this.own(mesh.geometry);
      found.push({ mesh, surface });
    });
    for (const { mesh } of found) { mesh.matrixWorld.decompose(mesh.position, mesh.quaternion, mesh.scale); mesh.removeFromParent(); mesh.updateMatrix(); mesh.matrixAutoUpdate = false; }
    return found;
  }

  /** A rigged person: the skinned meshes stay under their skeleton. */
  async model(path: string): Promise<Object3D> {
    const buffer = await this.track(this.bytes(path).then((response) => response.arrayBuffer())), scene = (await this.gltf.parseAsync(buffer, '')).scene;
    scene.traverse((node) => { const mesh = node as Mesh<BufferGeometry, Material>; if (mesh.isMesh) this.own(mesh.geometry); });
    return scene;
  }
  async file<T>(path: string, as: 'json' | 'arrayBuffer'): Promise<T> { return this.track(this.bytes(path).then((response) => response[as]() as Promise<T>)); }

  dispose(): void { this.disposed = true; for (const thing of this.owned) thing.dispose(); this.owned.clear(); this.textures.clear(); }
}
