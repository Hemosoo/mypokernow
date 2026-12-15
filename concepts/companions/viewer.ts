import { ACESFilmicToneMapping, DirectionalLight, HemisphereLight, PerspectiveCamera, PMREMGenerator, Scene, SRGBColorSpace, WebGLRenderer } from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { applyPose, neutralPose, type PuppyPose } from '../../src/puppy/pose';
import type { PuppyRig } from '../../src/puppy/model';
import { buildPuppy } from '../../src/puppy/model';
import { buildCat } from '../../src/puppy/cat-model';
import { buildOrigamiCat, buildOrigamiDog } from './origami';
import * as more from './more';

const MODELS: Record<string, { build: () => PuppyRig; env?: boolean }> = {
  currentDog: { build: buildPuppy }, currentCat: { build: buildCat },
  origamiDog: { build: buildOrigamiDog }, origamiCat: { build: buildOrigamiCat },
  ...more.MODELS,
};

const params = new URLSearchParams(location.search);
const key = params.get('model') ?? 'origamiDog';
const entry = MODELS[key]!;
const cat = key.toLowerCase().includes('cat');
const poses: [string, Partial<PuppyPose>][] = [
  ['stand', { headPitch: -0.05, headYaw: 0.15, tailLift: 0.3 }],
  ['trot', { gait: 1.1, stride: 1, bob: 0.01, tailLift: 0.4, tailWag: 0.6 }],
  ['sit', { sit: 1, headTilt: 0.18, headYaw: -0.2 }],
  cat ? ['sleep', { curl: 1, blink: 1 }] : ['sleep', { lie: 1, blink: 1 }],
  cat ? ['play', { pawR: 0.9, reachR: 0.5, headPitch: -0.15, earL: 0.4, earR: 0.4, tailLift: 1, tailWag: 1.2 }] : ['play', { bow: 1, mouth: 0.6, tongue: 0.7, tailLift: 1, tailWag: 1.4, earL: 0.4, earR: 0.4 }],
];

const only = params.get('only');
if (only !== null) poses.splice(0, poses.length, poses[Number(only)]!);
const W = Number(params.get('w') ?? 320), H = Number(params.get('h') ?? 340);
const canvas = document.createElement('canvas');
document.body.append(canvas);
const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(2);
renderer.setSize(W * poses.length, H);
renderer.outputColorSpace = SRGBColorSpace;
renderer.toneMapping = ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.setScissorTest(true);

const scene = new Scene();
scene.add(new HemisphereLight('#fff4e0', '#4a3424', 1.15));
const keyLight = new DirectionalLight('#fff1db', 2.1); keyLight.position.set(-20, 40, 30); scene.add(keyLight);
const rim = new DirectionalLight('#ffd79a', 1.5); rim.position.set(20, 25, -30); scene.add(rim);
if (entry.env) scene.environment = new PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;

const rig = entry.build();
rig.paint({ coat: params.get('coat') ?? undefined, catCoat: params.get('coat') ?? undefined } as never);
scene.add(rig.root);
const camera = new PerspectiveCamera(Number(params.get('fov') ?? 26), W / H, 0.1, 50);
const elevation = Number(params.get('elev') ?? 18) * Math.PI / 180, azimuth = Number(params.get('az') ?? 38) * Math.PI / 180, distance = Number(params.get('dist') ?? 4.2);
camera.position.set(Math.sin(azimuth) * Math.cos(elevation) * distance, 0.5 + Math.sin(elevation) * distance, Math.cos(azimuth) * Math.cos(elevation) * distance);
camera.lookAt(0, Number(params.get('look') ?? 0.5), 0);

let triangles = 0, calls = 0;
poses.forEach(([, pose], i) => {
  const full = { ...neutralPose(), ...pose };
  applyPose(rig, full);
  (rig as { face?: (p: typeof full) => void }).face?.(full);
  (rig as { viewport?: (h: number) => void }).viewport?.(H * 2);
  rig.root.updateMatrixWorld(true);
  renderer.setViewport(i * W, 0, W, H); renderer.setScissor(i * W, 0, W, H);
  renderer.info.reset();
  renderer.info.autoReset = false;
  renderer.render(scene, camera);
  if (i === 0) { triangles = renderer.info.render.triangles; calls = renderer.info.render.calls; }
});
let meshes = 0; rig.root.traverse((o) => { if ((o as { isMesh?: boolean }).isMesh || (o as { isLineSegments?: boolean }).isLineSegments) meshes++; });
Object.assign(globalThis, { __stats: { key, triangles, calls, meshes, poses: poses.map(([name]) => name) }, __done: true });
