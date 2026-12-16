import {
  AdditiveBlending, BackSide, BufferAttribute, BufferGeometry, CanvasTexture, CatmullRomCurve3, Color, DoubleSide, DynamicDrawUsage, Euler, Group, IcosahedronGeometry,
  InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, PlaneGeometry, Points, Quaternion, ShaderMaterial, SphereGeometry, SRGBColorSpace, TubeGeometry, Vector3,
  type Material, type Texture,
} from 'three';

/**
 * Parts for the cinema's shots, all procedural (no image or model files):
 * a painted anime sky, cel-shaded rock shards with a glowing rim, petals and
 * sparks, light ribbons that draw themselves, and the table's own cards.
 */

/** A small seeded generator, so a shot is identical every time it is drawn at the same progress. */
export function seeded(seed: number): () => number {
  let s = (Math.abs(Math.floor(seed)) % 2147483646) + 1;
  return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
}

/** Everything a shot makes, freed together. */
export class Kit {
  private readonly owned: { dispose(): void }[] = [];
  keep<T extends { dispose(): void }>(thing: T): T { this.owned.push(thing); return thing; }
  dispose(): void { for (const thing of this.owned) thing.dispose(); this.owned.length = 0; }
}

export interface SkyLook { top: string; mid: string; horizon: string; sun: string; cloudLit: string; cloudShade: string; sunDirection: Vector3; brightness?: number }

/** A painted sky dome: three-colour gradient, a soft sun and banded anime clouds that drift with progress. */
export function sky(kit: Kit, look: SkyLook): { mesh: Mesh; drift(value: number): void } {
  const material = kit.keep(new ShaderMaterial({
    side: BackSide, depthWrite: false,
    uniforms: {
      top: { value: new Color(look.top) }, mid: { value: new Color(look.mid) }, horizon: { value: new Color(look.horizon) },
      sun: { value: new Color(look.sun) }, sunDirection: { value: look.sunDirection.clone().normalize() },
      cloudLit: { value: new Color(look.cloudLit) }, cloudShade: { value: new Color(look.cloudShade) }, drift: { value: 0 }, brightness: { value: look.brightness ?? 0.75 },
    },
    vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: /* glsl */`
      uniform vec3 top; uniform vec3 mid; uniform vec3 horizon; uniform vec3 sun; uniform vec3 sunDirection;
      uniform vec3 cloudLit; uniform vec3 cloudShade; uniform float drift; uniform float brightness;
      varying vec3 vDir;
      float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p){ vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y); }
      float fbm(vec2 p){ float v = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { v += a * noise(p); p *= 2.03; a *= 0.5; } return v; }
      void main(){
        vec3 d = normalize(vDir);
        float h = d.y;
        vec3 colour = mix(horizon, mid, smoothstep(-0.05, 0.25, h));
        colour = mix(colour, top, smoothstep(0.25, 0.8, h));
        float s = max(dot(d, sunDirection), 0.0);
        colour += sun * (pow(s, 90.0) * 1.6 + pow(s, 8.0) * 0.12);
        // Clouds: projected onto a layer above, banded into shade, body and lit rim like painted cels.
        vec2 p = d.xz / max(0.12, d.y + 0.18) * 1.4 + vec2(drift, drift * 0.35);
        float c = fbm(p) + 0.18 * (1.0 - smoothstep(-0.1, 0.5, h));
        float body = smoothstep(0.54, 0.555, c), lit = smoothstep(0.63, 0.645, c + s * 0.12);
        vec3 cloud = mix(cloudShade, cloudLit, lit);
        float mask = body * smoothstep(-0.08, 0.05, h) * (1.0 - smoothstep(0.55, 0.85, h));
        colour = mix(colour, cloud, mask);
        gl_FragColor = vec4(colour * brightness, 1.0);
      }`,
  }));
  const mesh = new Mesh(kit.keep(new SphereGeometry(400, 48, 24)), material);
  return { mesh, drift: (value) => { material.uniforms.drift!.value = value; } };
}

/** Cel-shaded rock shards drifting in a tunnel around the camera's path, rim-lit in the accent. */
export function shards(kit: Kit, random: () => number, count: number, around: { zFrom: number; zTo: number; inner: number; outer: number }, rim: string, body = '#2a2238') {
  const base = new IcosahedronGeometry(1, 2);
  const position = base.attributes.position!;
  const lumps = [random() * 6, random() * 6, random() * 6];
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
    // A rock: lumpy, slightly flattened, and cut by a couple of facets.
    const k = 0.82 + 0.16 * Math.sin(x * 2.3 + lumps[0]!) * Math.cos(y * 1.9 + lumps[1]!) + 0.1 * Math.sin(z * 3.1 + lumps[2]!) - 0.12 * Math.max(0, x + y * 0.4 - 0.55);
    position.setXYZ(i, x * k, y * k * 0.78, z * k);
  }
  const geometry = kit.keep(base);
  geometry.computeVertexNormals();
  const material = kit.keep(new ShaderMaterial({
    uniforms: { body: { value: new Color(body) }, rim: { value: new Color(rim) }, light: { value: new Vector3(-0.4, 0.8, 0.45).normalize() } },
    vertexShader: /* glsl */`
      varying vec3 vNormal; varying vec3 vView;
      void main(){
        vec4 world = modelMatrix * instanceMatrix * vec4(position, 1.0);
        vNormal = normalize(mat3(modelMatrix * instanceMatrix) * normal);
        vView = normalize(cameraPosition - world.xyz);
        gl_Position = projectionMatrix * viewMatrix * world;
      }`,
    fragmentShader: /* glsl */`
      uniform vec3 body; uniform vec3 rim; uniform vec3 light;
      varying vec3 vNormal; varying vec3 vView;
      void main(){
        vec3 n = normalize(vNormal);
        float d = dot(n, light);
        float band = 0.35 + step(0.05, d) * 0.4 + step(0.6, d) * 0.25;
        float edge = pow(1.0 - max(dot(n, normalize(vView)), 0.0), 3.0);
        vec3 colour = body * band + rim * smoothstep(0.35, 0.6, edge) * 1.6;
        gl_FragColor = vec4(colour, 1.0);
      }`,
  }));
  const mesh = new InstancedMesh(geometry, material, count);
  mesh.instanceMatrix.setUsage(DynamicDrawUsage);
  const items = Array.from({ length: count }, () => {
    const angle = random() * Math.PI * 2, distance = around.inner + (around.outer - around.inner) * Math.sqrt(random());
    return {
      at: new Vector3(Math.cos(angle) * distance, Math.sin(angle) * distance * 0.7, around.zFrom + (around.zTo - around.zFrom) * random()),
      size: 0.25 + random() ** 2 * 1.9, spin: new Vector3(random() - 0.5, random() - 0.5, random() - 0.5).multiplyScalar(3), phase: random() * 6,
    };
  });
  const matrix = new Matrix4(), q = new Quaternion(), e = new Euler(), s = new Vector3();
  const place = (time: number): void => {
    items.forEach((item, i) => {
      e.set(item.phase + item.spin.x * time, item.phase * 0.7 + item.spin.y * time, item.spin.z * time);
      q.setFromEuler(e); s.setScalar(item.size);
      matrix.compose(new Vector3(item.at.x, item.at.y + Math.sin(time * 0.8 + item.phase) * 0.3, item.at.z), q, s);
      mesh.setMatrixAt(i, matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
  };
  place(0);
  return { mesh, place };
}

/** Petals: small tumbling quads that stream past the camera. */
export function petals(kit: Kit, random: () => number, count: number, around: { zFrom: number; zTo: number; spread: number }, colours: string[]) {
  const geometry = kit.keep(new PlaneGeometry(0.18, 0.11));
  const material = kit.keep(new MeshBasicMaterial({ side: DoubleSide, vertexColors: false, color: 0xd8d8d8, transparent: true, opacity: 0.95, toneMapped: false }));
  const mesh = new InstancedMesh(geometry, material, count);
  mesh.instanceMatrix.setUsage(DynamicDrawUsage);
  const palette = colours.map((c) => new Color(c));
  const items = Array.from({ length: count }, (_, i) => {
    mesh.setColorAt(i, palette[i % palette.length]!);
    return { at: new Vector3((random() - 0.5) * around.spread * 2, (random() - 0.5) * around.spread, around.zFrom + (around.zTo - around.zFrom) * random()),
      fall: 0.4 + random() * 0.8, spin: new Vector3(random() * 6, random() * 6, random() * 6), phase: random() * 6, size: 0.6 + random() * 0.9 };
  });
  const matrix = new Matrix4(), q = new Quaternion(), e = new Euler(), s = new Vector3();
  const place = (time: number, wind = 0): void => {
    items.forEach((item, i) => {
      e.set(item.spin.x * time + item.phase, item.spin.y * time, item.spin.z * time);
      q.setFromEuler(e); s.setScalar(item.size);
      matrix.compose(new Vector3(item.at.x + Math.sin(time * 1.3 + item.phase) * 0.5 + wind * time, item.at.y - item.fall * time, item.at.z), q, s);
      mesh.setMatrixAt(i, matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = false;
  };
  place(0);
  return { mesh, place };
}

/** A soft round glow, for sparks, card halos and flares. */
export function glowTexture(kit: Kit): Texture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const c = canvas.getContext('2d');
  if (c) {
    const g = c.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.18, 'rgba(255,255,255,0.75)'); g.addColorStop(0.5, 'rgba(255,255,255,0.18)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = g; c.fillRect(0, 0, 128, 128);
  }
  return kit.keep(new CanvasTexture(canvas));
}

/** Sparks and embers: additive points that glow under bloom. */
export function sparks(kit: Kit, random: () => number, count: number, around: { zFrom: number; zTo: number; spread: number }, colour: string, texture: Texture) {
  const positions = new Float32Array(count * 3), seeds = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    positions.set([(random() - 0.5) * around.spread * 2, (random() - 0.5) * around.spread, around.zFrom + (around.zTo - around.zFrom) * random()], i * 3);
    seeds[i] = random();
  }
  const geometry = kit.keep(new BufferGeometry());
  geometry.setAttribute('position', new BufferAttribute(positions, 3));
  geometry.setAttribute('seed', new BufferAttribute(seeds, 1));
  const material = kit.keep(new ShaderMaterial({
    transparent: true, depthWrite: false, blending: AdditiveBlending,
    uniforms: { colour: { value: new Color(colour) }, time: { value: 0 }, rise: { value: 0 }, map: { value: texture }, scale: { value: 300 } },
    vertexShader: /* glsl */`
      attribute float seed; uniform float time; uniform float rise; uniform float scale; varying float vSeed;
      void main(){ vSeed = seed; vec3 p = position; p.y += rise * time * (0.5 + seed) + sin(time * 3.0 + seed * 20.0) * 0.12;
        vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_PointSize = scale * (0.04 + seed * 0.08) / -mv.z; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: /* glsl */`
      uniform vec3 colour; uniform sampler2D map; uniform float time; varying float vSeed;
      void main(){ float twinkle = 0.55 + 0.45 * sin(time * 9.0 + vSeed * 40.0); gl_FragColor = vec4(colour * 1.3 * twinkle, 1.0) * texture2D(map, gl_PointCoord); }`,
  }));
  const points = new Points(geometry, material);
  points.frustumCulled = false;
  return { points, at: (time: number, rise = 0) => { material.uniforms.time!.value = time; material.uniforms.rise!.value = rise; } };
}

/** A light ribbon along a curve that draws itself: a hot head and a fading tail, bright enough to bloom. */
export function ribbon(kit: Kit, points: Vector3[], colour: string, radius = 0.06) {
  const curve = new CatmullRomCurve3(points, false, 'catmullrom', 0.4);
  const geometry = kit.keep(new TubeGeometry(curve, Math.max(64, points.length * 40), radius, 8, false));
  const material = kit.keep(new ShaderMaterial({
    transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide,
    uniforms: { colour: { value: new Color(colour) }, head: { value: 0 }, tail: { value: 0.35 }, power: { value: 1 } },
    vertexShader: 'varying float vU; void main(){ vU = uv.x; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: /* glsl */`
      uniform vec3 colour; uniform float head; uniform float tail; uniform float power; varying float vU;
      void main(){
        if (vU > head) discard;
        float body = smoothstep(head - tail, head, vU);
        float hot = smoothstep(head - 0.02, head, vU);
        vec3 c = colour * (0.45 + body * 1.5) + vec3(1.0) * hot * 0.9;
        gl_FragColor = vec4(c * power, body * power);
      }`,
  }));
  const mesh = new Mesh(geometry, material);
  return { mesh, curve, draw: (head: number, power = 1, tail = 0.35) => { material.uniforms.head!.value = head; material.uniforms.power!.value = power; material.uniforms.tail!.value = tail; } };
}

/** A card in 3D: its real face and back (drawn sharp from the SVG artwork), and a halo behind. */
export function card(kit: Kit, face: string, back: string, aspect: number, halo: Texture, haloColour: string) {
  const group = new Group();
  const geometry = kit.keep(new PlaneGeometry(aspect, 1));
  const texture = (url: string): Texture => {
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(512 * aspect); canvas.height = 512;
    const result = kit.keep(new CanvasTexture(canvas));
    result.colorSpace = SRGBColorSpace;
    result.anisotropy = 4;
    const image = new Image();
    image.onload = () => { canvas.getContext('2d')?.drawImage(image, 0, 0, canvas.width, canvas.height); result.needsUpdate = true; };
    image.src = url;
    return result;
  };
  // Just under the bloom threshold: the cards stay crisp while light glows around them.
  const front = new Mesh(geometry, kit.keep(new MeshBasicMaterial({ map: texture(face), color: 0xe8e8e8, transparent: true, toneMapped: false })));
  const rear = new Mesh(geometry, kit.keep(new MeshBasicMaterial({ map: texture(back), color: 0xe8e8e8, transparent: true, toneMapped: false })));
  rear.rotation.y = Math.PI;
  const glow = new Mesh(kit.keep(new PlaneGeometry(aspect * 1.9, 1.9)), kit.keep(new MeshBasicMaterial({ map: halo, color: new Color(haloColour), transparent: true, depthWrite: false, blending: AdditiveBlending, toneMapped: false })));
  glow.position.z = -0.02;
  group.add(glow, front, rear);
  return { group, glow: glow.material as MeshBasicMaterial };
}

/** A tall pillar of light, for the river's aura. */
export function pillar(kit: Kit, colour: string) {
  const material = kit.keep(new ShaderMaterial({
    transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide,
    uniforms: { colour: { value: new Color(colour) }, time: { value: 0 }, power: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: /* glsl */`
      uniform vec3 colour; uniform float time; uniform float power; varying vec2 vUv;
      void main(){
        float edge = 1.0 - abs(vUv.x - 0.5) * 2.0;
        float streak = 0.6 + 0.4 * sin(vUv.x * 40.0 + time * 4.0) * sin(vUv.y * 9.0 - time * 12.0);
        float fade = smoothstep(0.0, 0.25, vUv.y) * (1.0 - smoothstep(0.6, 1.0, vUv.y));
        gl_FragColor = vec4(colour * 2.0 * streak, 1.0) * pow(edge, 2.5) * fade * power;
      }`,
  }));
  const mesh = new Mesh(kit.keep(new PlaneGeometry(2.4, 9, 1, 1)), material);
  return { mesh, at: (time: number, power: number) => { material.uniforms.time!.value = time; material.uniforms.power!.value = power; } };
}

export type { Material };
