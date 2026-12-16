import { Vector2, Vector3 } from 'three';

/**
 * The film look, in one pass after bloom and depth of field:
 * - a colour grade (lift into the shadows, gain on the highlights, a little saturation),
 * - chromatic aberration that grows towards the edges and pulses on hits,
 * - a vignette and fine film grain,
 * - anime speed lines: thin streaks radiating from the action, flickering every frame,
 * - an impact frame: the picture flattened to stark ink-and-paper contrast with an accent tint,
 * - letterbox bars that close in from top and bottom.
 */
export const GradeShader = {
  name: 'CinemaGrade',
  uniforms: {
    tDiffuse: { value: null },
    resolution: { value: new Vector2(1, 1) },
    time: { value: 0 },
    lift: { value: new Vector3(0, 0, 0) },
    gain: { value: new Vector3(1, 1, 1) },
    saturation: { value: 1.1 },
    aberration: { value: 0.002 },
    vignette: { value: 0.45 },
    grain: { value: 0.05 },
    speed: { value: 0 },
    speedCentre: { value: new Vector2(0.5, 0.5) },
    impact: { value: 0 },
    impactTint: { value: new Vector3(1, 0.2, 0.25) },
    letterbox: { value: 0 },
    exposure: { value: 1 },
  },
  vertexShader: /* glsl */`
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */`
    uniform sampler2D tDiffuse;
    uniform vec2 resolution; uniform float time;
    uniform vec3 lift; uniform vec3 gain; uniform float saturation;
    uniform float aberration; uniform float vignette; uniform float grain;
    uniform float speed; uniform vec2 speedCentre;
    uniform float impact; uniform vec3 impactTint; uniform float letterbox; uniform float exposure;
    varying vec2 vUv;
    float hash(float n) { return fract(sin(n) * 43758.5453123); }
    float hash2(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main() {
      vec2 uv = vUv;
      vec2 fromCentre = uv - 0.5;
      float edge = dot(fromCentre, fromCentre);
      // Chromatic aberration, stronger at the edges.
      vec2 shift = fromCentre * aberration * (1.0 + edge * 6.0);
      vec3 colour = vec3(texture2D(tDiffuse, uv + shift).r, texture2D(tDiffuse, uv).g, texture2D(tDiffuse, uv - shift).b);
      colour *= exposure;
      // Grade: lift the shadows, gain the highlights, saturate.
      colour = lift + colour * gain;
      float luma = dot(colour, vec3(0.2126, 0.7152, 0.0722));
      colour = mix(vec3(luma), colour, saturation);
      // Speed lines: thin streaks radiating from the action, flickering frame to frame.
      vec2 aspect = vec2(resolution.x / resolution.y, 1.0);
      vec2 d = (uv - speedCentre) * aspect;
      float angle = atan(d.y, d.x);
      float radius = length(d);
      float slot = floor((angle + 3.14159) * 70.0);
      float flicker = floor(time * 24.0);
      float line = step(0.82, hash(slot * 7.13 + flicker * 3.1)) * smoothstep(0.18, 0.62, radius) * (0.55 + 0.45 * hash(slot + flicker));
      float thin = smoothstep(0.5, 0.0, abs(fract((angle + 3.14159) * 70.0) - 0.5) * 2.0 - 0.2);
      colour = mix(colour, vec3(1.0), clamp(line * thin * speed, 0.0, 1.0) * 0.85);
      // Vignette and grain.
      colour *= 1.0 - vignette * smoothstep(0.08, 0.55, edge * 1.6);
      colour += (hash2(uv * resolution + time * 61.0) - 0.5) * grain;
      // Impact frame: ink and paper, with the accent in the darks.
      float ink = step(0.45, dot(colour, vec3(0.2126, 0.7152, 0.0722)));
      vec3 impactColour = mix(impactTint * 0.18, vec3(1.0, 0.98, 0.95), ink);
      colour = mix(colour, impactColour, impact);
      // Letterbox.
      float bar = letterbox * 0.5;
      if (uv.y < bar || uv.y > 1.0 - bar) colour = vec3(0.0);
      gl_FragColor = vec4(clamp(colour, 0.0, 1.0), 1.0);
    }`,
};
