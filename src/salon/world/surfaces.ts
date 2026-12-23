import { Color, DoubleSide, FrontSide, MeshPhysicalMaterial, MeshStandardMaterial, ShaderChunk, Vector2, Vector3, type IUniform, type Texture, type WebGLProgramParametersWithUniforms } from 'three';
import type { Assets, SalonManifest, SurfaceSpec } from '../engine/assets';

/**
 * Surfaces for the room. Still things take their light from the baked maps, so their
 * shader is changed in four ways: read the light as it was stored, ignore the fill
 * lights that exist only for people and props, keep the lamp (it must cast shadows),
 * and reflect the room from where the surface actually is instead of from its centre.
 */
export interface Shared { roomMin: IUniform<Vector3>; roomMax: IUniform<Vector3>; probe: IUniform<Vector3>; time: IUniform<number>; flicker: IUniform<number> }

export const shared = (): Shared => ({
  roomMin: { value: new Vector3(-4.5, 0, -4) }, roomMax: { value: new Vector3(4.5, 3.5, 3.8) }, probe: { value: new Vector3(0, 1.32, 0) }, time: { value: 0 }, flicker: { value: 1 },
});

/** Replace part of a shader, loudly: a hook that three.js has renamed must never pass unnoticed. */
export function swap(source: string, find: string, put: string): string {
  if (!source.includes(find)) throw new Error(`Salon shader hook missing: ${find.slice(0, 60)}`);
  return source.replace(find, () => put);
}

const WORLD_PARS = 'varying vec3 vSalonWorld;';
const BOX = /* glsl */`
uniform vec3 uRoomMin; uniform vec3 uRoomMax; uniform vec3 uProbe; varying vec3 vSalonWorld;
vec3 salonBox( vec3 dir ) {
  vec3 a = ( uRoomMax - vSalonWorld ) / dir, b = ( uRoomMin - vSalonWorld ) / dir, far = max( a, b );
  return vSalonWorld + dir * max( min( min( far.x, far.y ), far.z ), 0.05 ) - uProbe;
}`;

/** Reflections corrected for where in the room the surface is. */
export function boxReflections(shader: WebGLProgramParametersWithUniforms, room: Shared): void {
  Object.assign(shader.uniforms, { uRoomMin: room.roomMin, uRoomMax: room.roomMax, uProbe: room.probe });
  shader.vertexShader = swap(swap(shader.vertexShader, '#include <common>', `#include <common>\n${WORLD_PARS}`),
    '#include <project_vertex>', '#include <project_vertex>\nvec4 salonW = vec4( transformed, 1.0 );\n#ifdef USE_INSTANCING\nsalonW = instanceMatrix * salonW;\n#endif\nvSalonWorld = ( modelMatrix * salonW ).xyz;');
  shader.fragmentShader = swap(swap(shader.fragmentShader, '#include <common>', `#include <common>\n${BOX}`), '#include <envmap_physical_pars_fragment>',
    swap(ShaderChunk.envmap_physical_pars_fragment, 'reflectVec = transformDirectionByInverseViewMatrix( reflectVec, viewMatrix );', 'reflectVec = salonBox( transformDirectionByInverseViewMatrix( reflectVec, viewMatrix ) );'));
}

const NO_FILLS = swap(ShaderChunk.lights_fragment_begin, '#if ( NUM_POINT_LIGHTS > 0 ) && defined( RE_Direct )', '#if ( 0 > 1 )');
// Stored as the cube root of light/scale; Cycles gives radiance, three wants irradiance.
// The bake already holds the bounced light the environment map would add again.
const BAKED = swap(swap(ShaderChunk.lights_fragment_maps, 'vec3 lightMapIrradiance = lightMapTexel.rgb * lightMapIntensity;',
  'vec3 lightMapIrradiance = lightMapTexel.rgb * lightMapTexel.rgb * lightMapTexel.rgb * lightMapIntensity * PI; salonLit = lightMapIrradiance;'),
'iblIrradiance += getIBLIrradiance( geometryNormal );', '');

export function baked(material: MeshStandardMaterial, room: Shared, light: Texture, scale: number, extra?: (shader: WebGLProgramParametersWithUniforms) => void): void {
  material.lightMap = light;
  material.lightMapIntensity = scale;
  material.onBeforeCompile = (shader) => {
    boxReflections(shader, room);
    shader.fragmentShader = swap(swap(shader.fragmentShader, '#include <lights_fragment_begin>', NO_FILLS), '#include <lights_fragment_maps>', `vec3 salonLit = vec3( 0.0 );\n${BAKED}\n#ifdef USE_ENVMAP\n// Dark corners reflect dark things.\nfloat salonOcc = smoothstep( 0.0, 0.42, dot( salonLit, vec3( 0.333 ) ) );\nradiance *= mix( 0.16, 1.0, salonOcc );\n#ifdef USE_CLEARCOAT\nclearcoatRadiance *= mix( 0.3, 1.0, salonOcc );\n#endif\n#endif`);
    extra?.(shader);
  };
  material.customProgramCacheKey = () => `salon-baked-${extra ? extra.toString().length : 0}`;
}

export class Surfaces {
  constructor(private readonly assets: Assets, private readonly manifest: SalonManifest, readonly room: Shared, private readonly rich: boolean) {}

  /** A surface by its name in the Blender scene. */
  async make(name: string): Promise<MeshStandardMaterial> {
    const clean = name.replace(/\.\d+$/, ''), spec = this.manifest.materials[clean];
    return spec ? this.scan(clean, spec) : this.model(clean);
  }

  private async scan(name: string, spec: SurfaceSpec): Promise<MeshStandardMaterial> {
    const { assets } = this, coat = this.rich ? spec.coat ?? 0 : 0;
    const material = assets.own(coat || spec.sheen ? new MeshPhysicalMaterial() : new MeshStandardMaterial());
    material.name = name;
    if (spec.emit) {
      material.color.set(0); material.emissive.setRGB(...spec.emit); material.emissiveIntensity = spec.power ?? 1; material.roughness = 1;
      if (spec.tex) material.emissiveMap = await assets.texture(`${spec.tex}_diff`);
      return material;
    }
    material.roughness = spec.rough ?? 0.5; material.metalness = spec.metal ?? 0;
    if (material instanceof MeshPhysicalMaterial) {
      if (coat) { material.clearcoat = coat; material.clearcoatRoughness = 0.2; }
      if (spec.sheen) { material.sheen = 1; material.sheenColor.setRGB(...spec.sheen); material.sheenRoughness = 0.42; material.specularIntensity = 0.18; }
    } else if (spec.coat) material.roughness *= 1 - spec.coat * 0.35;
    if (!spec.tex) { material.color.setRGB(...spec.color!); return material; }
    const tint = spec.tint ?? [1, 1, 1], k = spec.mono ? 3.2 : 1;
    material.color.setRGB(tint[0] * k, tint[1] * k, tint[2] * k);
    [material.map, material.normalMap] = await Promise.all([assets.texture(`${spec.tex}_diff`), this.optional((spec.nor || !spec.noarm) && !spec.smooth ? `${spec.nor ?? spec.tex}_nor` : undefined)]);
    if (!spec.noarm && !spec.smooth && spec.tex !== 'rug') { const arm = await this.optional(`${spec.tex}_arm`); if (arm) { material.roughnessMap = arm; } }
    if (spec.mono) material.userData.mono = true;
    return material;
  }

  private optional(name: string | undefined): Promise<Texture | null> { return name ? this.assets.texture(name, 'data').catch(() => null) : Promise.resolve(null); }

  /** A Poly Haven prop with its own maps. */
  private async model(name: string): Promise<MeshStandardMaterial> {
    const spec = this.manifest.models[name], material = this.assets.own(new MeshStandardMaterial({ name, roughness: 0.7 }));
    if (!spec) return material;
    const [map, nor, arm] = await Promise.all([spec.map ? this.assets.texture(spec.map) : null, this.optional(spec.nor), this.optional(spec.arm)]);
    material.map = map; material.normalMap = nor; material.roughnessMap = arm; material.metalnessMap = arm;
    material.roughness = spec.roughnessFactor ?? 1; material.metalness = arm ? spec.metallicFactor ?? 1 : spec.metallicFactor ?? 0;
    if (spec.color) material.color.setRGB(spec.color[0]!, spec.color[1]!, spec.color[2]!);
    if (spec.double) material.side = DoubleSide;
    if (spec.alpha === 'MASK') { material.alphaTest = 0.5; material.side = DoubleSide; material.alphaToCoverage = true; }
    else if (spec.alpha) { material.transparent = true; material.depthWrite = false; material.side = FrontSide; if (!map) material.opacity = 0.12; }
    if (/flame/.test(name)) { material.color.set(0); material.emissive = new Color(1, 0.52, 0.18); material.emissiveIntensity = 7; material.transparent = false; material.map = null; }
    return material;
  }
}

/** Monochrome a scan's colour so a tint can dye it. */
export const monochrome = (shader: WebGLProgramParametersWithUniforms): void => {
  shader.fragmentShader = swap(shader.fragmentShader, '#include <map_fragment>', '#include <map_fragment>\n#ifdef USE_MAP\ndiffuseColor.rgb = diffuse * dot( sampledDiffuseColor.rgb, vec3( 0.2126, 0.7152, 0.0722 ) );\n#endif');
};
export const normalDepth = (material: MeshStandardMaterial, depth: number): void => { material.normalScale = new Vector2(depth, depth); };
