import { HalfFloatType, LinearFilter, Mesh, NoBlending, OrthographicCamera, PlaneGeometry, ShaderMaterial, Vector2, WebGLRenderTarget, type Camera, type Scene, type WebGLRenderer } from 'three';
import type { Tier } from './governor';

const VERTEX = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }';
const pass = (fragmentShader: string, uniforms: ShaderMaterial['uniforms']): ShaderMaterial => new ShaderMaterial({ vertexShader: VERTEX, fragmentShader, uniforms, depthTest: false, depthWrite: false, blending: NoBlending, toneMapped: false });

/**
 * From light to picture. The room is drawn in linear half floats with multisampling;
 * glare is a chain of half-size blurs added back a little at a time (no threshold, so a
 * lamp glows because it is bright, not because it crossed a line); then the film stock:
 * AgX, a warm-over-cool split, vignette, fine grain, and dither so dark walls never band.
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
  vec2 p = vUv - 0.5; vec3 c = texture2D( uMap, vUv ).rgb; c = mix( c, texture2D( uGlare, vUv ).rgb, uGlow );
  float r = dot( p * vec2( uAspect * 0.62, 1.0 ), p * vec2( uAspect * 0.62, 1.0 ) ); c *= 1.0 - uVignette * smoothstep( 0.06, 0.62, r );
  c = agx( c * uExposure ); float y = dot( c, vec3( 0.2126, 0.7152, 0.0722 ) );
  c *= mix( vec3( 0.93, 0.985, 1.07 ), vec3( 1.035, 1.0, 0.955 ), smoothstep( 0.0, 0.42, y ) );
  c = mix( c * 12.92, 1.055 * pow( max( c, 0.0 ), vec3( 0.41666 ) ) - 0.055, step( 0.0031308, c ) );
  float n = hash( gl_FragCoord.xy + fract( uTime * 7.13 ) * 517.0 ) + hash( gl_FragCoord.yx + fract( uTime * 3.71 ) * 311.0 ) - 1.0; c += n * ( uGrain * ( 1.0 - y ) + 0.7 / 255.0 );
  gl_FragColor = vec4( c * uFade, 1.0 );
}`, { uMap: { value: null }, uGlare: { value: null }, uGlow: { value: 0.06 }, uTime: { value: 0 }, uAspect: { value: 1.78 }, uExposure: { value: 1 }, uFade: { value: 1 }, uGrain: { value: 0.012 }, uVignette: { value: 0.42 } });

  constructor(private readonly renderer: WebGLRenderer, private tier: Tier) {
    this.scene = this.target(4, 4, tier.samples, true); this.quad.frustumCulled = false;
  }
  private target(width: number, height: number, samples = 0, depth = false): WebGLRenderTarget {
    const target = new WebGLRenderTarget(width, height, { type: HalfFloatType, samples, depthBuffer: depth, minFilter: LinearFilter, magFilter: LinearFilter, generateMipmaps: false });
    return target;
  }
  /** Size in real pixels. */
  resize(width: number, height: number, tier = this.tier): void {
    if (tier.samples !== this.tier.samples || this.levels.length === 0) { this.scene.dispose(); this.scene = this.target(width, height, tier.samples, true); }
    this.tier = tier; this.scene.setSize(width, height); this.levels.forEach((level) => level.dispose()); this.levels = [];
    let w = width, h = height;
    for (let i = 0; i < tier.bloom; i++) { w = Math.max(2, w >> 1); h = Math.max(2, h >> 1); this.levels.push(this.target(w, h)); }
    this.grade.uniforms.uAspect!.value = width / height;
  }
  private draw(material: ShaderMaterial, target: WebGLRenderTarget | null): void { this.quad.material = material; this.renderer.setRenderTarget(target); this.renderer.render(this.quad, this.camera); }

  render(world: Scene, camera: Camera, time: number): void {
    const { renderer, levels, down, up, grade } = this;
    renderer.setRenderTarget(this.scene); renderer.render(world, camera);
    const auto = renderer.info.autoReset; renderer.info.autoReset = false;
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
  dispose(): void { this.scene.dispose(); for (const target of [...this.levels, ...this.spares]) target?.dispose(); this.quad.geometry.dispose(); for (const material of [this.down, this.up, this.grade]) material.dispose(); }
}
