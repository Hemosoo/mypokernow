import {
  AdditiveBlending, BufferAttribute, BufferGeometry, Color, CubeCamera, DoubleSide, Group, HalfFloatType, InstancedMesh, Mesh, MeshStandardMaterial, Object3D,
  PMREMGenerator, PlaneGeometry, PointLight, Points, Scene, ShaderMaterial, SpotLight, Vector3, WebGLCubeRenderTarget, type Light, type Texture, type WebGLRenderer,
} from 'three';
import { widen, type Assets, type SalonManifest } from '../engine/assets';
import { baked, boxReflections, monochrome, shared, Surfaces, swap, type Shared } from './surfaces';
import { CRISP } from '../props/cards';
import { bottleGlass, flame, rainGlass } from './glass';

const HEARTH = new Vector3(4.42, 0.05, -0.75);

/** The standing set: the shell, its furniture, the table, the lamp, and everything that glows. */
export class Room {
  readonly scene = new Scene();
  readonly shared: Shared = shared();
  /** Lamp over the table: the only lights that cast shadows. */
  readonly keys: SpotLight[] = [];
  environment: Texture | undefined;
  private readonly fire: PointLight;
  private readonly fills: PointLight[] = [];
  private readonly dust: Points;
  chairs: InstancedMesh | undefined;
  /** Surfaces that see the room but not the lamp's glowing underside. */
  private readonly unlit: MeshStandardMaterial[] = [];
  private readonly lampParts: Mesh[] = [];

  private constructor(readonly manifest: SalonManifest, private readonly assets: Assets) {
    this.scene.background = new Color(0x000000);
    // Fill lights are for people, cards and chips only; still surfaces ignore them (see surfaces.ts).
    const fill = (x: number, y: number, z: number, colour: number, power: number, reach: number): PointLight => {
      const light = new PointLight(colour, power, reach, 2); light.position.set(x, y, z); this.scene.add(light); this.fills.push(light); return light;
    };
    fill(0, 1.95, -3.3, 0xff9a48, 9, 7); fill(-3.9, 1.75, -0.6, 0x7ea8ff, 5.5, 6.5); this.fire = fill(3.7, 0.7, -0.75, 0xff6a24, 6, 5.5);
    this.dust = this.makeDust();
    this.scene.add(this.dust);
  }

  static async load(assets: Assets, manifest: SalonManifest, rich: boolean): Promise<Room> {
    const room = new Room(manifest, assets), surfaces = new Surfaces(assets, manifest, room.shared, rich);
    await Promise.all([room.still('shell', surfaces), room.still('props', surfaces), room.table(surfaces), room.fixtures(surfaces), room.seat(surfaces)]);
    room.lamp(); room.hearth(); room.scene.traverse((part) => { if ((part as Light).isLight) part.layers.enable(CRISP); });
    return room;
  }

  /** A baked group: everything in it takes its light from one map. */
  private async still(group: string, surfaces: Surfaces): Promise<void> {
    const { assets, manifest } = this, [meshes, light] = await Promise.all([assets.meshes(group), assets.texture(`light_${group}`, 'light')]);
    await Promise.all(meshes.map(async ({ mesh, surface }) => {
      const spec = manifest.materials[surface];
      if (spec?.bottle) mesh.material = assets.own(bottleGlass(spec.color as [number, number, number], await assets.texture('onyx_diff'), this.shared));
      else if (surface === 'window') mesh.material = assets.own(rainGlass(await assets.texture('city_diff'), this.shared));
      else {
        const material = await surfaces.make(surface);
        if (spec?.glass) { material.transparent = true; material.opacity = 0.16; material.depthWrite = false; }
        if (!spec?.emit) baked(material, this.shared, light, manifest.light[group]!, material.userData.mono ? monochrome : undefined);
        if (!spec?.emit) this.unlit.push(material);
        mesh.material = material;
        // Only what stands under the lamp is worth a second look from the shadow map.
        mesh.receiveShadow = surface === 'rug' || surface === 'parquet';
      }
      this.scene.add(mesh);
    }));
  }

  private async table(surfaces: Surfaces): Promise<void> {
    const { assets, manifest } = this, [meshes, light, print] = await Promise.all([assets.meshes('table'), assets.texture('light_table', 'light'), assets.texture('feltprint', 'data')]);
    await Promise.all(meshes.map(async ({ mesh, surface }) => {
      const material = await surfaces.make(surface);
      if (surface === 'felt') {
        // The cloth's own UVs lay the printed line and crest across the table; the weave repeats every half metre.
        baked(material, this.shared, light, manifest.light.table!, (shader) => {
          shader.uniforms.uPrint = { value: print };
          shader.vertexShader = swap(shader.vertexShader, '#include <uv_vertex>', '#include <uv_vertex>\nvPrintUv = uv;\n#ifdef USE_MAP\nvMapUv = position.xz / 0.5;\n#endif\n#ifdef USE_NORMALMAP\nvNormalMapUv = position.xz / 0.26;\n#endif').replace('#include <common>', '#include <common>\nvarying vec2 vPrintUv;');
          shader.fragmentShader = swap(shader.fragmentShader, '#include <map_fragment>', `#include <map_fragment>
float salonInk = texture2D( uPrint, vPrintUv ).r * ( 0.72 + 0.28 * sampledDiffuseColor.r ); diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.50, 0.33, 0.12 ), salonInk * 0.85 );`).replace('#include <common>', '#include <common>\nuniform sampler2D uPrint; varying vec2 vPrintUv;');
        });
        material.normalScale.set(0.34, 0.34);
      } else baked(material, this.shared, light, manifest.light.table!);
      mesh.material = material; mesh.receiveShadow = true; mesh.castShadow = true;
      this.scene.add(mesh);
    }));
  }

  private async fixtures(surfaces: Surfaces): Promise<void> {
    await Promise.all((await this.assets.meshes('fixtures')).map(async ({ mesh, surface }) => { const material = await surfaces.make(surface); this.unlit.push(material); mesh.material = material; this.lampParts.push(mesh); this.scene.add(mesh); }));
  }

  /** Ten chairs, one mesh. Yours is pulled out of the way of your own eyes. */
  private async seat(surfaces: Surfaces): Promise<void> {
    const [{ mesh, surface }] = await this.assets.meshes('chair') as [Awaited<ReturnType<Assets['meshes']>>[number]];
    const material = await surfaces.make(surface), seats = this.manifest.seats;
    const geometry = widen(mesh.geometry); geometry.applyMatrix4(mesh.matrix);
    const chairs = this.assets.own(new InstancedMesh(geometry, material, seats.length)), pose = new Object3D(), first = seats[0]!;
    // The exported chair still stands where the first one did in the scene: undo that, then place each.
    const home = new Object3D(); home.position.set(first.x + first.nx * 0.4, 0.012, first.z + first.nz * 0.4); home.rotation.y = Math.atan2(first.nx, first.nz); home.updateMatrix(); geometry.applyMatrix4(home.matrix.clone().invert());
    seats.forEach((seat, index) => {
      pose.position.set(seat.x + seat.nx * 0.4, 0.012, seat.z + seat.nz * 0.4); pose.rotation.y = Math.atan2(seat.nx, seat.nz); pose.updateMatrix(); chairs.setMatrixAt(index, pose.matrix);
    });
    chairs.castShadow = true; chairs.receiveShadow = true; material.onBeforeCompile = (shader) => boxReflections(shader, this.shared);
    this.chairs = chairs; this.scene.add(chairs);
  }

  private lamp(): void {
    for (const [x, y, z] of this.manifest.lamp) {
      const light = new SpotLight(new Color(1, 0.74, 0.47), 11.3, 7, 1.2, 0.6, 2);
      light.position.set(x, y, z); light.target.position.set(x * 1.05, 0, z); light.castShadow = true;
      light.shadow.camera.near = 0.35; light.shadow.camera.far = 3.4; light.shadow.bias = -0.0004; light.shadow.normalBias = 0.012; light.shadow.radius = 5;
      this.keys.push(light); this.scene.add(light, light.target);
    }
  }

  private hearth(): void {
    const sheet = this.assets.own(new PlaneGeometry(0.66, 0.56, 1, 1)), group = new Group();
    [[0, 0, 0], [0.05, 0.02, 0.5], [-0.06, 0.03, 1]].forEach(([dx, dz, seed], index) => {
      const material = this.assets.own(flame(this.shared)); material.uniforms.uSeed!.value = seed!;
      const mesh = new Mesh(sheet, material); mesh.position.set(HEARTH.x + dx!, HEARTH.y + 0.33, HEARTH.z + dz!); mesh.rotation.y = -Math.PI / 2 + (index - 1) * 0.42; mesh.scale.setScalar(1 - index * 0.14); mesh.renderOrder = 5; group.add(mesh);
    });
    const bed = this.assets.own(new MeshStandardMaterial({ color: 0x0a0503, emissive: 0xff3a08, emissiveIntensity: 2.6, roughness: 1, side: DoubleSide }));
    const embers = new Mesh(this.assets.own(new PlaneGeometry(0.62, 0.3)), bed); embers.rotation.x = -Math.PI / 2; embers.rotation.z = Math.PI / 2; embers.position.set(HEARTH.x, 0.055, HEARTH.z); group.add(embers);
    this.scene.add(group);
  }

  /** Dust in the lamplight: it only shows where the lamp's cone passes. */
  private makeDust(): Points {
    const count = 420, place = new Float32Array(count * 3), seed = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) { place.set([(Math.random() - 0.5) * 3.6, 0.8 + Math.random() * 1.35, (Math.random() - 0.5) * 2.6], i * 3); seed.set([Math.random(), Math.random(), Math.random()], i * 3); }
    const geometry = this.assets.own(new BufferGeometry()); geometry.setAttribute('position', new BufferAttribute(place, 3)); geometry.setAttribute('seed', new BufferAttribute(seed, 3));
    const material = this.assets.own(new ShaderMaterial({
      uniforms: { uTime: this.shared.time, uPixel: { value: 1 } }, transparent: true, depthWrite: false, blending: AdditiveBlending,
      vertexShader: /* glsl */`attribute vec3 seed; uniform float uTime; uniform float uPixel; varying float vA;
void main() { vec3 p = position; float t = uTime * ( 0.03 + seed.x * 0.05 ); p.x += sin( t * 2.1 + seed.y * 40.0 ) * 0.16 + sin( t * 5.3 + seed.z * 9.0 ) * 0.03; p.y = 0.8 + mod( p.y - 0.8 - uTime * 0.004 * ( seed.z - 0.35 ), 1.35 ); p.z += cos( t * 1.7 + seed.x * 40.0 ) * 0.14;
  vec4 mv = viewMatrix * vec4( p, 1.0 ); float drop = ( 2.06 - p.y ), reach = drop * 1.9 + 0.1; float inCone = smoothstep( reach, reach * 0.35, length( vec2( max( abs( p.x ) - 0.5, 0.0 ), p.z ) ) );
  vA = inCone * ( 0.25 + 0.75 * pow( 0.5 + 0.5 * sin( uTime * ( 0.6 + seed.y ) + seed.x * 60.0 ), 3.0 ) ) * smoothstep( 0.12, 0.5, -mv.z ); gl_PointSize = clamp( uPixel * ( 0.8 + seed.z * 1.4 ) * 1.6 / -mv.z, 1.0, 5.0 * uPixel ); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: /* glsl */`varying float vA; void main() { float d = length( gl_PointCoord - 0.5 ); gl_FragColor = vec4( vec3( 1.0, 0.78, 0.5 ) * vA * smoothstep( 0.5, 0.0, d ) * 0.10, 1.0 ); }`,
    }));
    const dust = new Points(geometry, material); dust.frustumCulled = false; dust.renderOrder = 6;
    return dust;
  }

  /**
   * Photograph the finished room from over the table, for everything shiny to reflect. Twice:
   * with the lamp for what lies under it, and without for the walls and ceiling, which would
   * otherwise mirror a glowing underside they cannot see.
   */
  capture(renderer: WebGLRenderer): void {
    const shoot = (lamp: boolean): Texture => {
      const target = new WebGLCubeRenderTarget(256, { type: HalfFloatType, generateMipmaps: false }), camera = new CubeCamera(0.05, 30, target);
      camera.position.copy(this.shared.probe.value); for (const part of this.lampParts) part.visible = lamp;
      camera.update(renderer, this.scene);
      const generator = new PMREMGenerator(renderer), made = this.assets.own(generator.fromCubemap(target.texture));
      generator.dispose(); target.dispose(); return made.texture;
    };
    this.dust.visible = false; if (this.chairs) this.chairs.visible = false;
    const walls = shoot(false), under = shoot(true);
    this.dust.visible = true; if (this.chairs) this.chairs.visible = true;
    for (const material of this.unlit) { material.envMap = walls; material.needsUpdate = true; }
    this.environment = under; this.scene.environment = under;
  }

  shadows(size: number): void { for (const light of this.keys) { light.shadow.mapSize.set(size, size); /* The same softness on the cloth at any resolution, without spreading the samples into dots. */ light.shadow.radius = Math.max(1, (size / 2048) * 3.2); light.shadow.map?.dispose(); light.shadow.map = null; } }
  pixel(ratio: number): void { (this.dust.material as ShaderMaterial).uniforms.uPixel!.value = ratio; }

  update(time: number): void {
    this.shared.time.value = time;
    const flicker = 1 + 0.16 * Math.sin(time * 11.3) * Math.sin(time * 4.7) + 0.10 * Math.sin(time * 23.1 + 1.3) + 0.07 * Math.sin(time * 2.1);
    this.shared.flicker.value = flicker; this.fire.intensity = 6 * flicker;
  }
}
