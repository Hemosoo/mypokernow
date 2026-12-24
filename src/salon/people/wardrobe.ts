import { DoubleSide, MeshStandardMaterial, ShaderChunk, type SkinnedMesh } from 'three';
import type { Assets } from '../engine/assets';
import { swap } from '../world/surfaces';
import { Body } from './body';
import type { PeopleManifest, PersonSpec } from './motion';

/**
 * Skin lets a little light through: past the edge of the lamplight it goes warm, not
 * black. The falloff is widened, most in red, which is the part of subsurface scattering
 * the eye actually notices at conversation distance.
 */
// Diffuse only: a highlight past the terminator would sparkle.
const SOFT_SKIN = ShaderChunk.lights_physical_pars_fragment.replace(/reflectedLight\.directDiffuse \+= irradiance \* BRDF_Lambert/, () => 'vec3 salonWrap = vec3( 0.2, 0.09, 0.055 ); reflectedLight.directDiffuse += saturate( ( dot( geometryNormal, directLight.direction ) + salonWrap ) / ( 1.0 + salonWrap ) ) * directLight.color * BRDF_Lambert');
if (SOFT_SKIN === ShaderChunk.lights_physical_pars_fragment) throw new Error('Salon shader hook missing: skin');

export async function dress(assets: Assets, manifest: PeopleManifest, person: PersonSpec, size: number): Promise<Body> {
  const folder = 'people', [model, ...materials] = await Promise.all([
    assets.model(`people/${person.id}.glb`),
    ...Object.entries(person.parts).map(async ([part, spec]) => {
      const [map, normalMap, rough] = await Promise.all([assets.texture(spec.map, 'colour', { folder, size: Math.min(size, spec.alpha ? 512 : 2048) }), spec.nor ? assets.texture(spec.nor, 'data', { folder, size: part === 'head' ? size : Math.min(size, 512) }) : null, spec.arm ? assets.texture(spec.arm, 'data', { folder, size: Math.min(size, 512) }) : null]);
      const material = assets.own(new MeshStandardMaterial({ name: part, map, normalMap, roughnessMap: rough, roughness: 1, metalness: 0, envMapIntensity: 0.8 }));
      if (spec.alpha) { material.alphaTest = 0.34; material.color.set(0xb8b8b8); material.envMapIntensity = 0.25; material.side = DoubleSide; material.alphaToCoverage = true; material.roughness = 0.8; material.forceSinglePass = true; }
      if (part !== 'opacity') { material.onBeforeCompile = (shader) => { shader.fragmentShader = swap(shader.fragmentShader, '#include <lights_physical_pars_fragment>', part === 'head' ? SOFT_SKIN : ShaderChunk.lights_physical_pars_fragment); }; material.customProgramCacheKey = () => `salon-person-${part === 'head'}`; }
      return material;
    }),
  ]);
  const wardrobe = new Map(materials.map((material) => [material.name, material]));
  model.traverse((node) => { const mesh = node as SkinnedMesh; if (mesh.isSkinnedMesh) { const old = mesh.material as MeshStandardMaterial; const worn = wardrobe.get(old.name.replace(/\.\d+$/, '')); if (worn) mesh.material = worn; else mesh.visible = false; /* left out on purpose: see BARE in art/salon/pack_people.py */ old.dispose(); } });
  return new Body(model, manifest);
}
