import { DepthTexture, HalfFloatType, MeshBasicMaterial, LinearFilter, Mesh, NoBlending, OrthographicCamera, PlaneGeometry, ShaderMaterial, Vector2, Vector3, Vector4, WebGLRenderTarget, type PerspectiveCamera, type Scene, type WebGLRenderer } from 'three';
import { CRISP } from '../props/cards';
import type { Tier } from './governor';

const VERTEX = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }';
const pass = (fragmentShader: string, uniforms: ShaderMaterial['uniforms']): ShaderMaterial => new ShaderMaterial({ vertexShader: VERTEX, fragmentShader, uniforms, depthTest: false, depthWrite: false, blending: NoBlending, toneMapped: false });

const corner = new Vector3();
/**
 * From light to picture. The room is drawn in linear half floats with multisampling;
 * glare is a chain of half-size blurs added back a little at a time (no threshold, so a
 * lamp glows because it is bright, not because it crossed a line); then the film stock:
 * AgX, a warm-over-cool split, vignette, fine grain, and dither so dark walls never band.
 *
 * The room may be drawn with fewer pixels than the window has, to keep it moving. What has to
 * be read is not: cards lying open are drawn again at the window's own resolution and laid
 * over the same spot, wherever nothing (a hand, a head) is in front of them.
 */
export class Post {
  private scene: WebGLRenderTarget;
  private levels: WebGLRenderTarget[] = [];
  private readonly quad = new Mesh(new PlaneGeometry(2, 2));
  private readonly camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly down = pass(/* glsl */`varying vec2 vUv; uniform sampler2D uMap; uniform vec2 uTexel; uniform float uFirst;
vec3 s( float x, float y ) { return min( texture2D( uMap, vUv + vec2( x, y ) * uTexel ).rgb, vec3( 60.0 ) ); }
float k( vec3 c ) { return uFirst > 0.5 ? 1.0 / ( 1.0 + max( c.r, max( c.g, c.b ) ) ) : 1.0; }
void main() {
  vec3 a = s( -2., 2. ), b = s( 0., 2. ), c = s( 2., 2. ), d = s( -2., 0. ), e = s( 0., 0. ), f = s( 2., 0. ), g = s( -2., -2. ), h = s( 0., -2. ), i = s( 2., -2. ), j = s( -1., 1. ), l = s( 1., 1. ), m = s( -1., -1. ), n = s( 1., -1. );
  vec3 q0 = ( j + l + m + n ) * 0.25, q1 = ( a + b + d + e ) * 0.25, q2 = ( b + c + e + f ) * 0.25, q3 = ( d + e + g + h ) * 0.25, q4 = ( e + f + h + i ) * 0.25;
  float w0 = 0.5 * k( q0 ), w1 = 0.125 * k( q1 ), w2 = 0.125 * k( q2 ), w3 = 0.125 * k( q3 ), w4 = 0.125 * k( q4 );
  gl_FragColor = vec4( ( q0 * w0 + q1 * w1 + q2 * w2 + q3 * w3 + q4 * w4 ) / ( w0 + w1 + w2 + w3 + w4 ), 1.0 );
}`, { uMap: { value: null }, uTexel: { value: new Vector2() }, uFirst: { value: 0 } });
  private readonly up = pass(/* glsl */`varying vec2 vUv; uniform sampler2D uMap; uniform sampler2D uBase; uniform vec2 uTexel; uniform float uMix;
void main() { vec2 t = uTexel; vec3 c = texture2D( uMap, vUv ).rgb * 4.0;
  c += ( texture2D( uMap, vUv + vec2( t.x, 0. ) ).rgb + texture2D( uMap, vUv - vec2( t.x, 0. ) ).rgb + texture2D( uMap, vUv + vec2( 0., t.y ) ).rgb + texture2D( uMap, vUv - vec2( 0., t.y ) ).rgb ) * 2.0;
  c += texture2D( uMap, vUv + t ).rgb + texture2D( uMap, vUv - t ).rgb + texture2D( uMap, vUv + vec2( t.x, -t.y ) ).rgb + texture2D( uMap, vUv + vec2( -t.x, t.y ) ).rgb;
  gl_FragColor = vec4( mix( texture2D( uBase, vUv ).rgb, c / 16.0, uMix ), 1.0 ); }`, { uMap: { value: null }, uBase: { value: null }, uTexel: { value: new Vector2() }, uMix: { value: 0.62 } });
  readonly grade = pass(/* glsl */`varying vec2 vUv; uniform sampler2D uMap; uniform sampler2D uGlare; uniform float uGlow; uniform float uTime; uniform float uAspect; uniform float uFade; uniform float uGrain; uniform float uVignette;
uniform sampler2D uDepth; uniform sampler2D uSharp; uniform sampler2D uSharpDepth; uniform vec4 uRect; uniform vec2 uTexel; uniform vec2 uSharpTexel; uniform vec2 uRange;
float away( float d ) { return uRange.x * uRange.y / ( uRange.y - d * ( uRange.y - uRange.x ) ); }
#define toneMappingExposure uExposure
uniform float uExposure;
#define saturate( a ) clamp( a, 0.0, 1.0 )
const mat3 IN = mat3( 0.856627153315983, 0.137318972929847, 0.11189821299995, 0.0951212405381588, 0.761241990602591, 0.0767994186031903, 0.0482516061458583, 0.101439036467562, 0.811302368396859 );
const mat3 OUT = mat3( 1.1271005818144368, -0.1413297634984383, -0.14132976349843826, -0.11060664309660323, 1.157823702216272, -0.11060664309660294, -0.016493938717834573, -0.016493938717834257, 1.2519364065950405 );
const mat3 TO2020 = mat3( 0.6274, 0.0691, 0.0164, 0.3293, 0.9195, 0.0880, 0.0433, 0.0113, 0.8956 );
const mat3 TO709 = mat3( 1.6605, -0.1246, -0.0182, -0.5876, 1.1329, -0.1006, -0.0728, -0.0083, 1.1187 );
vec3 curve( vec3 x ) { vec3 a = x * x, b = a * a; return 15.5 * b * a - 40.14 * b * x + 31.96 * b - 6.868 * a * x + 0.4298 * a + 0.1191 * x - 0.00232; }
vec3 agx( vec3 c ) { c = IN * ( TO2020 * c ); c = clamp( ( log2( max( c, 1e-10 ) ) + 12.47393 ) / 16.5, 0.0, 1.0 ); c = curve( c );
  // A little more bite and colour than the neutral look.
  float y = dot( c, vec3( 0.2126, 0.7152, 0.0722 ) ); c = pow( max( c, 0.0 ), vec3( 1.16 ) ); c = y + ( c - y ) * 1.14;
  c = OUT * c; c = pow( max( c, 0.0 ), vec3( 2.2 ) ); return clamp( TO709 * c, 0.0, 1.0 ); }
float hash( vec2 p ) { vec3 q = fract( vec3( p.xyx ) * 0.1031 ); q += dot( q, q.yzx + 33.33 ); return fract( ( q.x + q.y ) * q.z ); }
void main() {
  vec2 p = vUv - 0.5; vec3 c = texture2D( uMap, vUv ).rgb; float far = away( texture2D( uDepth, vUv ).r );
  vec2 q = ( vUv - uRect.xy ) / max( uRect.zw, vec2( 1e-5 ) );
  if ( uRect.z > 0.0 && all( greaterThan( q, vec2( 0.0 ) ) ) && all( lessThan( q, vec2( 1.0 ) ) ) ) {
    vec4 card = texture2D( uSharp, q );
    if ( card.a > 0.004 ) {
      vec2 e = uSharpTexel, t = uTexel * 0.8; float mine = texture2D( uSharpDepth, q ).r;
      mine = min( mine, min( min( texture2D( uSharpDepth, q + vec2( e.x, 0. ) ).r, texture2D( uSharpDepth, q - vec2( e.x, 0. ) ).r ), min( texture2D( uSharpDepth, q + vec2( 0., e.y ) ).r, texture2D( uSharpDepth, q - vec2( 0., e.y ) ).r ) ) );
      // How much farther the cloth gets from one of the room's coarse pixels to the next, seen this flat.
      float mid = away( mine ), slope = abs( dFdy( mid ) ) / max( abs( dFdy( vUv.y ) ), 1e-6 ) * uTexel.y, near = mid - 0.003 - min( 0.03, slope ), seen = step( near, far );
      seen += step( near, away( texture2D( uDepth, vUv + vec2( t.x, 0. ) ).r ) ) + step( near, away( texture2D( uDepth, vUv - vec2( t.x, 0. ) ).r ) ) + step( near, away( texture2D( uDepth, vUv + vec2( 0., t.y ) ).r ) ) + step( near, away( texture2D( uDepth, vUv - vec2( 0., t.y ) ).r ) );
      c = mix( c, card.rgb / card.a, card.a * seen * 0.2 );
    }
  }
  c = mix( c, texture2D( uGlare, vUv ).rgb, uGlow );
  float r = dot( p * vec2( uAspect * 0.62, 1.0 ), p * vec2( uAspect * 0.62, 1.0 ) ); c *= 1.0 - uVignette * smoothstep( 0.06, 0.62, r );
  c = agx( c * uExposure ); float y = dot( c, vec3( 0.2126, 0.7152, 0.0722 ) );
  c *= mix( vec3( 0.93, 0.985, 1.07 ), vec3( 1.035, 1.0, 0.955 ), smoothstep( 0.0, 0.42, y ) );
  c = mix( c * 12.92, 1.055 * pow( max( c, 0.0 ), vec3( 0.41666 ) ) - 0.055, step( 0.0031308, c ) );
  float n = hash( gl_FragCoord.xy + fract( uTime * 7.13 ) * 517.0 ) + hash( gl_FragCoord.yx + fract( uTime * 3.71 ) * 311.0 ) - 1.0; c += n * ( uGrain * ( 1.0 - y ) + 0.7 / 255.0 );
  gl_FragColor = vec4( c * uFade, 1.0 );
}`, { uMap: { value: null }, uGlare: { value: null }, uGlow: { value: 0.06 }, uTime: { value: 0 }, uAspect: { value: 1.78 }, uExposure: { value: 1 }, uFade: { value: 1 }, uGrain: { value: 0.012 }, uVignette: { value: 0.42 },
    uDepth: { value: null }, uSharp: { value: null }, uSharpDepth: { value: null }, uRect: { value: new Vector4() }, uTexel: { value: new Vector2(1, 1) }, uSharpTexel: { value: new Vector2(1, 1) }, uRange: { value: new Vector2(0.02, 40) } });

  constructor(private readonly renderer: WebGLRenderer, private tier: Tier) {
    this.scene = this.target(4, 4, tier.samples, true); this.quad.frustumCulled = false;
  }
  private target(width: number, height: number, samples = 0, depth = false): WebGLRenderTarget {
    const target = new WebGLRenderTarget(width, height, { type: HalfFloatType, samples, depthBuffer: depth, minFilter: LinearFilter, magFilter: LinearFilter, generateMipmaps: false });
    if (depth) target.depthTexture = new DepthTexture(width, height); return target;
  }
  /** The window in real pixels, and how many of them the room is drawn with. */
  resize(window: { width: number; height: number }, width: number, height: number, tier = this.tier): void {
    this.window = window; if (tier.samples !== this.tier.samples || this.levels.length === 0) { this.scene.dispose(); this.scene = this.target(width, height, tier.samples, true); }
    this.tier = tier; this.scene.setSize(width, height); this.levels.forEach((level) => level.dispose()); this.levels = [];
    let w = width, h = height;
    for (let i = 0; i < tier.bloom; i++) { w = Math.max(2, w >> 1); h = Math.max(2, h >> 1); this.levels.push(this.target(w, h)); }
    this.grade.uniforms.uAspect!.value = width / height;
  }
  private draw(material: ShaderMaterial, target: WebGLRenderTarget | null): void { this.quad.material = material; this.renderer.setRenderTarget(target); this.renderer.render(this.quad, this.camera); }

  private window = { width: 1, height: 1 };
  private sharp: WebGLRenderTarget | undefined;
  /** Stands in for something readable while the room is drawn: only its shadow is. */
  private readonly ghost = new MeshBasicMaterial({ colorWrite: false, depthWrite: false });
  /** The part of the window that holds everything readable, or undefined when part of it is behind you. */
  private around(camera: PerspectiveCamera, readable: readonly Mesh[]): { x: number; y: number; w: number; h: number; width: number; height: number } | undefined {
    // An ordinary screen gets twice what it can show, averaged down: small print survives that far better.
    const fine = this.window.width < 2200 ? 2 : 1, width = this.window.width * fine, height = this.window.height * fine; let left = Infinity, right = -Infinity, low = Infinity, high = -Infinity;
    for (const mesh of readable) { mesh.updateWorldMatrix(true, false); mesh.geometry.boundingBox ?? mesh.geometry.computeBoundingBox(); const { min, max } = mesh.geometry.boundingBox!; for (let n = 0; n < 8; n++) { const at = corner.set(n & 1 ? max.x : min.x, n & 2 ? max.y : min.y, n & 4 ? max.z : min.z).applyMatrix4(mesh.matrixWorld).applyMatrix4(camera.matrixWorldInverse); if (at.z > -0.1) return undefined; at.applyMatrix4(camera.projectionMatrix); left = Math.min(left, at.x); right = Math.max(right, at.x); low = Math.min(low, at.y); high = Math.max(high, at.y); } }
    left = Math.max(-1, left); right = Math.min(1, right); low = Math.max(-1, low); high = Math.min(1, high); if (!(right > left && high > low)) return undefined;
    // In steps, so a turning head does not ask for a new picture every frame.
    return { x: Math.round((left * 0.5 + 0.5) * width) - 4, y: Math.round((0.5 - high * 0.5) * height) - 4, w: Math.min(width, Math.ceil((((right - left) / 2) * width + 8) / 192) * 192), h: Math.min(height, Math.ceil((((high - low) / 2) * height + 8) / 128) * 128), width, height };
  }
  /** Draw what is readable at the window's own resolution, into a picture just large enough for it. */
  private focus(world: Scene, camera: PerspectiveCamera, part: { x: number; y: number; w: number; h: number; width: number; height: number }): void {
    const { renderer, grade } = this, samples = Math.max(4, this.tier.samples); this.sharp ??= this.target(part.w, part.h, samples, true); if (this.sharp.width < part.w || this.sharp.height < part.h || this.sharp.width > part.w * 2 || this.sharp.height > part.h * 2) this.sharp.setSize(part.w, part.h);
    const { width: w, height: h } = this.sharp, { background } = world, { shadowMap } = renderer, shadows = shadowMap.autoUpdate, alpha = renderer.getClearAlpha();
    camera.setViewOffset(part.width, part.height, part.x, part.y, w, h); camera.layers.set(CRISP); world.background = null; shadowMap.autoUpdate = false; renderer.setClearAlpha(0);
    renderer.setRenderTarget(this.sharp); renderer.render(world, camera);
    renderer.setClearAlpha(alpha); shadowMap.autoUpdate = shadows; world.background = background; camera.layers.set(0); camera.clearViewOffset();
    (grade.uniforms.uRect!.value as Vector4).set(part.x / part.width, 1 - (part.y + h) / part.height, w / part.width, h / part.height); grade.uniforms.uSharp!.value = this.sharp.texture; grade.uniforms.uSharpDepth!.value = this.sharp.depthTexture; grade.uniforms.uSharpTexel!.value.set(1 / w, 1 / h);
  }

  render(world: Scene, camera: PerspectiveCamera, time: number, readable: readonly Mesh[] = []): void {
    const { renderer, levels, down, up, grade } = this, part = readable.length ? this.around(camera, readable) : undefined, own = part ? readable.map((mesh) => mesh.material) : [];
    if (part) for (const mesh of readable) mesh.material = this.ghost;
    renderer.setRenderTarget(this.scene); renderer.render(world, camera); if (part) readable.forEach((mesh, index) => { mesh.material = own[index]!; });
    const auto = renderer.info.autoReset; renderer.info.autoReset = false; if (part) this.focus(world, camera, part); else (grade.uniforms.uRect!.value as Vector4).set(0, 0, 0, 0);
    grade.uniforms.uDepth!.value = this.scene.depthTexture; grade.uniforms.uTexel!.value.set(1 / this.scene.width, 1 / this.scene.height); grade.uniforms.uRange!.value.set(camera.near, camera.far);
    let source = this.scene;
    for (const [index, level] of levels.entries()) { down.uniforms.uMap!.value = source.texture; down.uniforms.uTexel!.value.set(1 / source.width, 1 / source.height); down.uniforms.uFirst!.value = index === 0 ? 1 : 0; this.draw(down, level); source = level; }
    // Back up the chain, each level blended into the one above. The spare target is the level itself, read before it is written.
    let glare = levels[levels.length - 1]!;
    for (let index = levels.length - 2; index >= 0; index--) {
      const level = levels[index]!, spare = this.spare(index, level); up.uniforms.uMap!.value = glare.texture; up.uniforms.uBase!.value = level.texture; up.uniforms.uTexel!.value.set(1 / glare.width, 1 / glare.height); this.draw(up, spare); glare = spare;
    }
    grade.uniforms.uMap!.value = this.scene.texture; grade.uniforms.uGlare!.value = glare.texture; grade.uniforms.uTime!.value = time % 61; this.draw(grade, null);
    renderer.info.autoReset = auto;
  }
  private spares: (WebGLRenderTarget | undefined)[] = [];
  private spare(index: number, like: WebGLRenderTarget): WebGLRenderTarget {
    let found = this.spares[index];
    if (!found || found.width !== like.width || found.height !== like.height) { found?.dispose(); found = this.spares[index] = this.target(like.width, like.height); }
    return found;
  }
  dispose(): void { this.scene.depthTexture?.dispose(); this.scene.dispose(); this.ghost.dispose(); this.sharp?.depthTexture?.dispose(); this.sharp?.dispose(); for (const target of [...this.levels, ...this.spares]) target?.dispose(); this.quad.geometry.dispose(); for (const material of [this.down, this.up, this.grade]) material.dispose(); }
}
