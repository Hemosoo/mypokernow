import { AddEquation, CustomBlending, DoubleSide, OneFactor, ShaderMaterial, Vector3, type Texture } from 'three';
import type { Shared } from './surfaces';

const VARY = /* glsl */`varying vec3 vWorld; varying vec3 vN; varying vec2 vUvw;
void main() { vec4 w = modelMatrix * vec4( position, 1.0 ); vWorld = w.xyz; vN = normalize( mat3( modelMatrix ) * normal ); vUvw = uv; gl_Position = projectionMatrix * viewMatrix * w; }`;

/**
 * Bottles in front of a lit panel. The view ray is bent through the glass and followed to
 * the panel behind, so each bottle shows its own stretched, tinted piece of the onyx and
 * its shelf lights, which is what a backlit bar really looks like.
 */
export function bottleGlass(tint: [number, number, number], panel: Texture, room: Shared): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: { uTint: { value: new Vector3(...tint) }, uPanel: { value: panel }, uTime: room.time },
    vertexShader: VARY,
    fragmentShader: /* glsl */`uniform vec3 uTint; uniform sampler2D uPanel; varying vec3 vWorld; varying vec3 vN;
void main() {
  vec3 v = normalize( vWorld - cameraPosition ), n = normalize( vN ); float facing = clamp( -dot( n, v ), 0.0, 1.0 );
  vec3 bent = normalize( v - n * 0.55 * ( 1.0 - facing * 0.6 ) ); bent.z = min( bent.z, -0.12 );
  float t = ( -3.988 - vWorld.z ) / bent.z; vec3 hit = vWorld + bent * clamp( t, 0.0, 0.9 );
  vec2 uv = vec2( ( hit.x + 2.0 ) / 4.0, 1.0 - ( hit.y - 0.99 ) / 1.75 );
  vec3 lit = texture2D( uPanel, clamp( uv, 0.002, 0.998 ) ).rgb * 1.7;
  // More glass and liquid to cross near the middle, almost none at the rim.
  float depth = mix( 0.35, 1.5, facing ); vec3 c = lit * pow( max( uTint, vec3( 0.004 ) ) * 1.35, vec3( depth ) );
  float rim = pow( 1.0 - facing, 3.2 ); c += vec3( 1.0, 0.62, 0.34 ) * rim * 0.20;
  // A lamp-coloured window of light down the shoulder.
  c += vec3( 1.0, 0.8, 0.58 ) * pow( clamp( dot( reflect( v, n ), normalize( vec3( 0.25, 0.55, 0.8 ) ) ), 0.0, 1.0 ), 60.0 ) * 0.7;
  gl_FragColor = vec4( c, 1.0 );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}` });
}

/**
 * Wet windows over a night city. The city is a picture hung far outside, so it shifts
 * correctly as you move your head; drops cling, gather and run, each one a small lens.
 */
export function rainGlass(city: Texture, room: Shared): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: { uCity: { value: city }, uTime: room.time },
    vertexShader: VARY,
    fragmentShader: /* glsl */`uniform sampler2D uCity; uniform float uTime; varying vec3 vWorld; varying vec3 vN;
float h1( vec2 p ) { p = fract( p * vec2( 127.34, 311.7 ) ); p += dot( p, p + 34.23 ); return fract( p.x * p.y ); }
vec2 h2( vec2 p ) { float n = h1( p ); return vec2( n, h1( p + n + 7.1 ) ); }
// Beads that sit still, each fading and re-forming on its own clock.
vec3 beads( vec2 p, float size, float seed ) {
  vec2 g = p / size, id = floor( g ), f = fract( g ) - 0.5; vec2 r = h2( id + seed ); vec2 d = f - ( r - 0.5 ) * 0.7;
  float life = fract( r.x * 9.0 + uTime * ( 0.012 + r.y * 0.02 ) ), rad = 0.16 + 0.2 * r.y * smoothstep( 0.0, 0.1, life ) * ( 1.0 - smoothstep( 0.8, 1.0, life ) );
  float m = smoothstep( rad, rad * 0.55, length( d ) ) * step( 0.42, r.y ); return vec3( d / rad * m, m );
}
// Drops that run: a column each, sliding in fits, leaving a string of beads behind.
vec3 runs( vec2 p, float w, float seed ) {
  float col = floor( p.x / w ), r = h1( vec2( col, seed ) ), speed = 0.05 + r * 0.09; float t = uTime * speed + r * 31.0;
  float cell = 0.55, y = p.y + t + 0.05 * sin( t * 9.0 + r * 6.0 ) + 0.03 * sin( t * 23.0 ); float row = floor( y / cell ); float q = h1( vec2( col * 3.1 + seed, row ) );
  float wob = sin( p.y * 9.0 + r * 40.0 ) * 0.16 + sin( p.y * 23.0 + q * 9.0 ) * 0.05; float x = fract( p.x / w ) - 0.5 - ( q - 0.5 ) * 0.4 - wob * 0.6;
  float yy = fract( y / cell ); vec2 d = vec2( x * w, ( yy - 0.12 ) * cell ); float head = smoothstep( 0.020, 0.009, length( d * vec2( 1.0, 0.72 ) ) ) * step( 0.35, q );
  float trail = smoothstep( 0.0085, 0.002, abs( d.x ) ) * smoothstep( 0.0, 0.03, d.y ) * smoothstep( 0.36, 0.05, d.y ) * step( 0.35, q ); float beadsOnTrail = smoothstep( 0.35, 0.0, abs( fract( p.y * 42.0 + q * 5.0 ) - 0.5 ) );
  float m = max( head, trail * beadsOnTrail * 0.7 ); return vec3( d / 0.02 * m, m );
}
void main() {
  vec3 v = normalize( vWorld - cameraPosition ); vec2 p = vec2( vWorld.z, vWorld.y );
  vec3 a = beads( p, 0.021, 1.0 ), b = beads( p + 3.7, 0.046, 5.0 ), c = runs( p, 0.11, 2.0 ), d = runs( p + vec2( 0.043, 1.7 ), 0.17, 8.0 );
  vec2 lens = a.xy * 0.5 + b.xy * 0.8 + c.xy + d.xy; float wet = max( max( a.z * 0.7, b.z ), max( c.z, d.z ) );
  float t = ( -15.0 - vWorld.x ) / min( v.x, -0.02 ); vec3 hit = vWorld + v * t; vec2 uv = vec2( hit.z / 22.0 + 0.44, 0.60 - ( hit.y - 1.0 ) / 20.0 );
  // Through a drop the city is upside down and small.
  vec3 far = textureLod( uCity, uv, 2.2 ).rgb * 0.75 + textureLod( uCity, uv, 4.5 ).rgb * 0.45; vec3 near = textureLod( uCity, uv - lens * vec2( -0.16, 0.20 ), 1.0 ).rgb;
  vec3 col = mix( far, near * 1.35 + 0.012, wet );
  // Old glass keeps a little of the room.
  float fres = 0.035 + 0.5 * pow( 1.0 - abs( v.x ), 4.0 ); vec3 r = vec3( -v.x, v.y, v.z ); float bar = smoothstep( 0.10, 0.0, abs( r.z + 0.92 * r.x ) ) * smoothstep( 0.0, 0.12, r.y + 0.02 );
  col += vec3( 1.0, 0.56, 0.25 ) * ( bar * 0.5 + 0.05 ) * fres; col += pow( clamp( lens.y * 0.5 + 0.35, 0.0, 1.0 ), 5.0 ) * wet * vec3( 0.32, 0.38, 0.5 ) * 0.5;
  gl_FragColor = vec4( col * 1.15, 1.0 );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}` });
}

/** Two crossed sheets of flame, sparks and a bed of embers. All of it is the shader; nothing is simulated. */
export function flame(room: Shared): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: { uTime: room.time, uSeed: { value: 0 } }, transparent: true, depthWrite: false, side: DoubleSide,
    blending: CustomBlending, blendSrc: OneFactor, blendDst: OneFactor, blendEquation: AddEquation,
    vertexShader: VARY,
    fragmentShader: /* glsl */`uniform float uTime; uniform float uSeed; varying vec2 vUvw;
float hash( vec2 p ) { return fract( sin( dot( p, vec2( 41.3, 289.1 ) ) ) * 45758.5453 ); }
float noise( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f ); return mix( mix( hash( i ), hash( i + vec2( 1, 0 ) ), f.x ), mix( hash( i + vec2( 0, 1 ) ), hash( i + 1.0 ), f.x ), f.y ); }
float fbm( vec2 p ) { float s = 0.0, a = 0.5; for ( int i = 0; i < 4; i++ ) { s += a * noise( p ); p = p * 2.03 + 11.7; a *= 0.5; } return s; }
void main() {
  vec2 p = vUvw; float t = uTime * 1.15 + uSeed * 17.0; float x = ( p.x - 0.5 ) * 2.0;
  float sway = ( fbm( vec2( x * 1.1 + uSeed, p.y * 1.4 - t * 0.9 ) ) - 0.5 ) * 0.9 * p.y; x += sway;
  float tongues = fbm( vec2( x * 3.2 + uSeed * 5.0, p.y * 2.1 - t * 1.7 ) ), body = fbm( vec2( x * 1.6, p.y * 1.1 - t * 1.1 ) + 4.0 );
  float width = 0.82 * ( 1.0 - p.y * 0.62 ), edge = smoothstep( width, width * 0.25, abs( x ) );
  float f = edge * smoothstep( 0.0, 0.05, p.y ) * smoothstep( 0.02, 0.6, tongues * 1.15 + body * 0.5 - p.y * 1.02 + 0.10 ); f = clamp( f, 0.0, 1.0 );
  vec3 c = mix( vec3( 0.9, 0.09, 0.01 ), vec3( 1.0, 0.36, 0.05 ), smoothstep( 0.1, 0.5, f ) ); c = mix( c, vec3( 1.0, 0.80, 0.38 ), smoothstep( 0.55, 1.0, f ) );
  gl_FragColor = vec4( c * f * f * 5.2, 1.0 );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}` });
}
