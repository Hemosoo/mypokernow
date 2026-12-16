import { Fog, PerspectiveCamera, Scene, Vector3, type Texture } from 'three';
import type { ShotInput } from '../animation/cinema';
import { Kit, card, glowTexture, petals, pillar, ribbon, seeded, shards, sky, sparks } from './scene';

/**
 * The three shots of the Anime room, each a pure function of progress (0–1):
 * - Flop, "Skyfall": dusk. The camera rushes through a field of rim-lit rock shards
 *   and petals while three cards tumble out of the distance, flip, and lock into a
 *   row; two light ribbons race after them; an impact frame hits twice.
 * - Turn, "Thunder Drop": a storm. The card falls end over end through the clouds,
 *   lightning strikes twice, rain streaks past; it slams level.
 * - River, "Final Strike": crimson and gold. Slow motion: the camera circles the
 *   card while an aura pillar rises and three ribbons spiral up around it; the focus
 *   pulls from the background onto the card; a whip-zoom and a double impact.
 */
export interface Look {
  /** Colour grade: lift (added to the darks) and gain (multiplies the lights). */
  lift: [number, number, number]; gain: [number, number, number]; saturation: number;
  impactTint: [number, number, number];
}
export interface Frame {
  speed: number; speedCentre: [number, number]; impact: number; letterbox: number; aberration: number; exposure: number;
  focus: number; aperture: number; bloom: number;
}
export interface Shot { scene: Scene; camera: PerspectiveCamera; look: Look; update(progress: number): Frame; dispose(): void }

const clamp = (v: number, a = 0, b = 1): number => Math.min(b, Math.max(a, v));
const range = (t: number, a: number, b: number): number => clamp((t - a) / (b - a));
const smooth = (t: number): number => { const u = clamp(t); return u * u * (3 - 2 * u); };
const easeOut = (t: number): number => 1 - (1 - clamp(t)) ** 3;
const easeInOut = (t: number): number => { const u = clamp(t); return u < 0.5 ? 4 * u * u * u : 1 - (-2 * u + 2) ** 3 / 2; };
const pulse = (t: number, a: number, b: number): number => (t >= a && t < b ? 1 : 0);
const shake = (t: number, seed: number): number => Math.sin(t * 91.7 + seed) * 0.5 + Math.sin(t * 57.3 + seed * 2.1) * 0.5;

/** The cards' resting formation, centred on the origin, one unit tall. */
function formation(count: number, aspect: number): Vector3[] {
  const gap = 0.14, width = count * aspect + (count - 1) * gap;
  return Array.from({ length: count }, (_, i) => new Vector3(-width / 2 + aspect / 2 + i * (aspect + gap), 0, 0));
}

function base(input: ShotInput, fov: number): { kit: Kit; scene: Scene; camera: PerspectiveCamera; random: () => number; halo: Texture; aspect: number } {
  const kit = new Kit(), scene = new Scene();
  const camera = new PerspectiveCamera(fov, input.frame.width / Math.max(1, input.frame.height), 0.05, 900);
  const first = input.cards[0]!.rect;
  return { kit, scene, camera, random: seeded(input.seed), halo: glowTexture(kit), aspect: first.width / Math.max(1, first.height) };
}

// ───────────────────────────────────────────────────────────── Flop: Skyfall

export function skyfall(input: ShotInput): Shot {
  const { kit, scene, camera, random, halo, aspect } = base(input, 38);
  const k = clamp(input.intensity, 0.4, 1.7);
  scene.fog = new Fog('#24123c', 20, 80);
  const heaven = sky(kit, { top: '#090620', mid: '#2e1552', horizon: '#c23d63', sun: '#ffb36b', cloudLit: '#e07a74', cloudShade: '#33205e', sunDirection: new Vector3(0.75, 0.22, -0.6), brightness: 0.7 });
  scene.add(heaven.mesh);
  const field = shards(kit, random, Math.round(70 * k), { zFrom: -26, zTo: 34, inner: 1.7, outer: 11 }, input.accent);
  const fall = petals(kit, random, Math.round(260 * k), { zFrom: -16, zTo: 32, spread: 9 }, ['#ffd1dc', '#ffb3c7', '#fff4f7']);
  const embers = sparks(kit, random, Math.round(220 * k), { zFrom: -18, zTo: 30, spread: 10 }, input.glow, halo);
  scene.add(field.mesh, fall.mesh, embers.points);
  const rest = formation(input.cards.length, aspect);
  const cards = input.cards.map((item, i) => {
    const c = card(kit, item.face, item.back, aspect, halo, input.glow);
    const start = new Vector3((random() - 0.5) * 8, (random() - 0.5) * 5, -12 - random() * 8);
    const spin = new Vector3((random() - 0.5) * 9, (random() - 0.5) * 9, (random() - 0.5) * 7);
    scene.add(c.group);
    return { ...c, start, spin, rest: rest[i]!, delay: i * 0.05 };
  });
  // Two ribbons race in from behind the camera, weave through the shards and wrap the row.
  const weave = (side: number): Vector3[] => [
    new Vector3(side * 6, -3, 36), new Vector3(side * -3, 2.5, 22), new Vector3(side * 4, -1.5, 12), new Vector3(side * -2.5, 1.8, 4),
    new Vector3(side * 2.8, -0.9, -2), new Vector3(side * -2.4, 0.9, -1.6), new Vector3(side * 0.6, -0.95, -0.7), new Vector3(side * -3.2, 0.3, -0.9),
  ];
  const ribbons = [ribbon(kit, weave(1), input.accent, 0.035), ribbon(kit, weave(-1), input.glow, 0.025)];
  for (const r of ribbons) scene.add(r.mesh);
  camera.position.set(0, 0, 30);
  return {
    scene, camera,
    look: { lift: [0.035, 0.0, 0.05], gain: [1.08, 0.97, 1.02], saturation: 1.18, impactTint: [1, 0.25, 0.35] },
    update(p) {
      const time = p * 3.4;
      heaven.drift(time * 0.08);
      field.place(time); fall.place(time * 1.4, -0.6); embers.at(time, 0.2);
      // The dive: slow, then a rush through the field, then a soft push-in on the row.
      const travel = easeInOut(range(p, 0, 0.8));
      const rush = Math.sin(Math.PI * range(p, 0.1, 0.75));
      const z = 30 - travel * 25.6 - smooth(range(p, 0.8, 1)) * 0.6;
      const jolt = rush * 0.08 * k + (p > 0.88 ? (1 - range(p, 0.88, 1)) * 0.06 : 0);
      camera.position.set(Math.sin(time * 1.3) * 0.6 * (1 - travel) + shake(time, 1) * jolt, Math.cos(time * 0.9) * 0.35 * (1 - travel) + shake(time, 2) * jolt, z);
      camera.up.set(Math.sin(time * 1.1) * 0.12 * rush, 1, 0).normalize();
      camera.lookAt(0, 0, -2 * (1 - travel));
      // The cards: tumbling out of the distance, flipping face-up, locking into a row.
      for (const c of cards) {
        const u = easeOut(range(p, 0.08 + c.delay, 0.78 + c.delay * 0.5));
        const at = c.start.clone().lerp(c.rest, u);
        at.y += Math.sin(u * Math.PI) * 0.9;
        c.group.position.copy(at);
        const tumble = (1 - u) ** 2;
        const flip = Math.PI * (1 - smooth(range(p, 0.42 + c.delay, 0.74 + c.delay)));
        c.group.rotation.set(c.spin.x * tumble, flip + c.spin.y * tumble, c.spin.z * tumble);
        c.glow.opacity = 0.08 + 0.22 * smooth(range(p, 0.6, 0.85));
      }
      ribbons[0]!.draw(easeOut(range(p, 0.04, 0.86)), 1, 0.3);
      ribbons[1]!.draw(easeOut(range(p, 0.1, 0.9)), 0.9, 0.25);
      const hit = pulse(p, 0.9, 0.925) + pulse(p, 0.955, 0.98) * 0.85;
      return {
        speed: clamp(rush * 1.05) * k, speedCentre: [0.5, 0.5], impact: hit, letterbox: 0.2 * smooth(range(p, 0, 0.12)),
        aberration: 0.0015 + rush * 0.004 + hit * 0.01, exposure: 1 + 0.5 * pulse(p, 0.86, 0.9),
        focus: Math.max(0.5, camera.position.z), aperture: 0.0002 + 0.0024 * (1 - smooth(range(p, 0.55, 0.85))), bloom: 0.7 + hit * 0.3,
      };
    },
    dispose: () => kit.dispose(),
  };
}

// ───────────────────────────────────────────────────────────── Turn: Thunder Drop

export function thunder(input: ShotInput): Shot {
  const { kit, scene, camera, random, halo, aspect } = base(input, 34);
  const k = clamp(input.intensity, 0.4, 1.7);
  scene.fog = new Fog('#0a1830', 14, 60);
  const heaven = sky(kit, { top: '#02050f', mid: '#0b1f3e', horizon: '#2a6fae', sun: '#bfe8ff', cloudLit: '#5f93c8', cloudShade: '#14244a', sunDirection: new Vector3(-0.6, 0.4, -0.7), brightness: 0.7 });
  scene.add(heaven.mesh);
  const field = shards(kit, random, Math.round(26 * k), { zFrom: -20, zTo: 8, inner: 2.4, outer: 9 }, '#7fe9ff', '#161c2c');
  const rain = sparks(kit, random, Math.round(420 * k), { zFrom: -14, zTo: 8, spread: 9 }, '#9fdcff', halo);
  scene.add(field.mesh, rain.points);
  const c = card(kit, input.cards[0]!.face, input.cards[0]!.back, aspect, halo, '#8fe8ff');
  scene.add(c.group);
  // Lightning: jagged ribbons from the sky to the card, flashed on for a few frames each.
  const bolt = (side: number): Vector3[] => {
    const points: Vector3[] = [];
    let x = side * 5;
    for (let i = 0; i <= 9; i++) { x += (random() - 0.5) * 1.6 - side * 0.5; points.push(new Vector3(x, 14 - i * 1.6, -3 + (random() - 0.5) * 1.5)); }
    points.push(new Vector3(0, 0.4, 0));
    return points;
  };
  const bolts = [ribbon(kit, bolt(1), '#bff3ff', 0.05), ribbon(kit, bolt(-1), input.accent, 0.04)];
  for (const b of bolts) scene.add(b.mesh);
  return {
    scene, camera,
    look: { lift: [0.0, 0.02, 0.05], gain: [0.92, 1.04, 1.12], saturation: 1.12, impactTint: [0.2, 0.6, 1] },
    update(p) {
      const time = p * 2.6;
      heaven.drift(time * 0.15);
      field.place(time * 1.4); rain.at(time, -9);
      // The card falls end over end from the clouds, slowing as it comes level.
      const fall = easeOut(range(p, 0.05, 0.8));
      c.group.position.set(Math.sin(time * 2) * 0.4 * (1 - fall), 9 * (1 - fall), -2 * (1 - fall));
      const turns = (1 - fall) * 3.2 * Math.PI;
      c.group.rotation.set(turns, Math.PI * (1 - smooth(range(p, 0.55, 0.82))), Math.sin(time * 3) * 0.4 * (1 - fall));
      c.glow.opacity = 0.1 + 0.25 * smooth(range(p, 0.6, 0.85));
      // The camera tilts down with the fall, then holds close and low.
      const follow = easeInOut(range(p, 0, 0.85));
      camera.position.set(1.2 * (1 - follow), 5 - follow * 4.6, 8.5 - follow * 4.3);
      camera.lookAt(0, c.group.position.y * 0.85, 0);
      const strike = pulse(p, 0.42, 0.47) + pulse(p, 0.5, 0.53) * 0.7 + pulse(p, 0.7, 0.76);
      bolts[0]!.draw(strike > 0 && p < 0.6 ? 1 : 0, strike ? 1.6 : 0, 1);
      bolts[1]!.draw(p > 0.69 && p < 0.77 ? 1 : 0, 1.4, 1);
      const jolt = strike * 0.05 * k;
      camera.position.x += shake(time, 3) * jolt; camera.position.y += shake(time, 4) * jolt;
      const hit = pulse(p, 0.9, 0.93) + pulse(p, 0.96, 0.985) * 0.8;
      return {
        speed: clamp(Math.sin(Math.PI * range(p, 0.05, 0.75)) * 0.9) * k, speedCentre: [0.5, 0.15 + 0.35 * fall], impact: hit, letterbox: 0.2 * smooth(range(p, 0, 0.12)),
        aberration: 0.0015 + strike * 0.008 + hit * 0.01, exposure: 1 + strike * 0.9,
        focus: camera.position.distanceTo(c.group.position), aperture: 0.0003 + 0.0016 * (1 - fall), bloom: 0.7 + strike * 0.5 + hit * 0.3,
      };
    },
    dispose: () => kit.dispose(),
  };
}

// ───────────────────────────────────────────────────────────── River: Final Strike

export function finalStrike(input: ShotInput): Shot {
  const { kit, scene, camera, random, halo, aspect } = base(input, 32);
  const k = clamp(input.intensity, 0.4, 1.7);
  scene.fog = new Fog('#2a070c', 16, 70);
  const heaven = sky(kit, { top: '#0c0206', mid: '#420a15', horizon: '#d83a24', sun: '#ffc36a', cloudLit: '#e2774f', cloudShade: '#4a0f1c', sunDirection: new Vector3(0.1, 0.1, -1), brightness: 0.72 });
  scene.add(heaven.mesh);
  const field = shards(kit, random, Math.round(40 * k), { zFrom: -24, zTo: 10, inner: 2.6, outer: 12 }, '#ffb347', '#2b1418');
  const embers = sparks(kit, random, Math.round(320 * k), { zFrom: -10, zTo: 6, spread: 7 }, '#ffc061', halo);
  scene.add(field.mesh, embers.points);
  const aura = pillar(kit, input.glow);
  aura.mesh.position.set(0, 2.4, -0.4);
  scene.add(aura.mesh);
  const c = card(kit, input.cards[0]!.face, input.cards[0]!.back, aspect, halo, '#ffcf70');
  scene.add(c.group);
  // Three ribbons spiral up around the card like a power-up.
  const helix = (phase: number, r: number): Vector3[] => Array.from({ length: 14 }, (_, i) => {
    const a = phase + i * 0.75, y = -3 + i * 0.55;
    return new Vector3(Math.cos(a) * r * (1 - i * 0.03), y, Math.sin(a) * r * (1 - i * 0.03));
  });
  const coils = [ribbon(kit, helix(0, 1.6), input.accent, 0.04), ribbon(kit, helix(2.1, 1.9), '#ffd27a', 0.03), ribbon(kit, helix(4.2, 1.4), '#ffffff', 0.025)];
  for (const r of coils) scene.add(r.mesh);
  return {
    scene, camera,
    look: { lift: [0.05, 0.0, 0.0], gain: [1.12, 0.96, 0.86], saturation: 1.2, impactTint: [1, 0.15, 0.08] },
    update(p) {
      // Slow motion for most of the shot, then the whip.
      const time = p * 2.2;
      heaven.drift(time * 0.05);
      field.place(time * 0.5); embers.at(time, 1.2);
      const rise = smooth(range(p, 0.05, 0.4));
      c.group.position.set(0, -2.2 * (1 - rise) + Math.sin(time * 2) * 0.05, 0);
      c.group.rotation.set(0.25 * (1 - rise), Math.PI * (1 - smooth(range(p, 0.35, 0.7))) + Math.sin(time) * 0.15 * (1 - range(p, 0.7, 0.9)), 0.08 * Math.sin(time * 1.5));
      c.glow.opacity = 0.1 + 0.25 * smooth(range(p, 0.4, 0.8));
      aura.at(time, smooth(range(p, 0.1, 0.45)) * (1 - 0.6 * range(p, 0.85, 1)) * k);
      coils.forEach((coil, i) => coil.draw(easeOut(range(p, 0.12 + i * 0.06, 0.8 + i * 0.04)), 1, 1));
      // The camera circles from the side to the front, low and close, then whips in.
      const orbit = easeInOut(range(p, 0, 0.82));
      const angle = (-1.2 + orbit * 1.2), distance = 6.5 - orbit * 2.2 - easeOut(range(p, 0.82, 0.9)) * 1.1;
      camera.position.set(Math.sin(angle) * distance, 0.9 - orbit * 0.8, Math.cos(angle) * distance);
      camera.lookAt(0, 0.1, 0);
      const whip = range(p, 0.8, 0.88);
      camera.up.set(Math.sin(whip * Math.PI) * 0.18, 1, 0).normalize();
      const hit = pulse(p, 0.9, 0.93) + pulse(p, 0.955, 0.985) * 0.9;
      // The focus pulls from the shards behind onto the card.
      const pull = smooth(range(p, 0.3, 0.6));
      const focus = (1 - pull) * (distance + 8) + pull * distance;
      return {
        speed: clamp(Math.sin(Math.PI * whip) * 1.1 + rise * 0.15) * k, speedCentre: [0.5, 0.5], impact: hit, letterbox: 0.24 * smooth(range(p, 0, 0.12)),
        aberration: 0.0015 + Math.sin(Math.PI * whip) * 0.007 + hit * 0.012, exposure: 1 + 0.6 * pulse(p, 0.86, 0.9),
        focus, aperture: 0.0016 * (1 - range(p, 0.75, 0.9)) + 0.0002, bloom: 0.8 + hit * 0.3,
      };
    },
    dispose: () => kit.dispose(),
  };
}

export const SHOTS = { flop: skyfall, turn: thunder, river: finalStrike } as const;
