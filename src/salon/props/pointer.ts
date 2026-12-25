import { Vector3, CanvasTexture, Mesh, MeshBasicMaterial, PlaneGeometry, ShaderMaterial, SRGBColorSpace, LinearMipmapLinearFilter, Color, type Scene } from 'three';
import type { Left } from '../hud/clock';
import type { Pointing } from '../game/seating';
import { CRISP } from './cards';

const TINT = { fine: new Color(0.95, 0.52, 0.06), bank: new Color(0.95, 0.24, 0.02), low: new Color(0.9, 0.035, 0.02) } as const, INK = { fine: '#fff3d6', bank: '#ffc27a', low: '#ff8a70' } as const;

const across = new Vector3(), up = new Vector3(), down = new Vector3();

/**
 * Whose turn it is, thrown onto the cloth like a slide: an arrow that points at them, and the
 * seconds they have left at its tail, the right way up for you. The lit part of the shaft
 * runs out with their time. It is light, not a thing: chips and hands lie over it.
 */
export class Pointer {
  private readonly arrow: Mesh<PlaneGeometry, ShaderMaterial>;
  private readonly figure: Mesh<PlaneGeometry, MeshBasicMaterial>;
  private readonly pen: CanvasRenderingContext2D;
  private readonly texture: CanvasTexture;
  private chair: number | undefined;
  private shown = 0;
  private written = '';

  constructor(document: Document, scene: Scene, top: number, anisotropy: number, private readonly at: (chair: number) => Pointing & { /** Where you look from. */ from: { x: number; z: number } }) {
    const canvas = document.createElement('canvas'); canvas.width = canvas.height = 384; this.pen = canvas.getContext('2d')!; this.texture = new CanvasTexture(canvas); this.texture.colorSpace = SRGBColorSpace; this.texture.anisotropy = anisotropy; this.texture.minFilter = LinearMipmapLinearFilter;
    this.arrow = new Mesh(new PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new ShaderMaterial({ transparent: true, alphaTest: 0.01, uniforms: { uTint: { value: TINT.fine.clone() }, uLeft: { value: 1 }, uShown: { value: 0 }, uTime: { value: 0 }, uShape: { value: 0.5 } },
      vertexShader: 'varying vec2 vP; void main() { vP = vec2( uv.x - 0.5, uv.y ); gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }',
      // Along runs from the tail (0) to the tip (1); across from −0.5 to 0.5.
      fragmentShader: /* glsl */`varying vec2 vP; uniform vec3 uTint; uniform float uLeft; uniform float uShown; uniform float uTime; uniform float uShape;
float inside( float d ) { float w = max( fwidth( d ), 1e-4 ); return smoothstep( w, -w, d ); }
void main() {
  float y = vP.y, x = abs( vP.x ), neck = 0.60, tip = 0.965;
  // The head is a triangle with a notch in its back; the shaft tapers towards the tail.
  float head = max( ( x - 0.42 * ( tip - y ) / ( tip - neck ) ) * 0.72, ( neck - 0.05 + x * 0.24 ) - y );
  float shaft = max( x - mix( 0.05, 0.115, smoothstep( 0.0, neck, y ) ), max( 0.03 - y, y - neck - 0.02 ) );
  float lit = smoothstep( 0.0, 0.02, y - neck * ( 1.0 - uLeft ) ), run = 0.5 + 0.5 * cos( ( y * 1.5 - uTime * 0.9 ) * 6.2832 ), flow = 0.80 + 0.45 * run * run * run;
  float body = max( inside( head ), inside( shaft ) * mix( 0.22, 1.0, lit ) ), d = min( head, shaft ), halo = exp( -max( d, 0.0 ) * 17.0 ) * 0.30 * smoothstep( 0.0, 0.1, y ) * smoothstep( 0.5, 0.36, x ) * smoothstep( 1.0, 0.95, y );
  float a = max( body * 0.94, halo ) * uShown; if ( a < 0.012 ) discard;
  gl_FragColor = vec4( uTint * mix( 1.0, 1.05 * flow, body ), a );
}` }));
    this.figure = new Mesh(new PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new MeshBasicMaterial({ map: this.texture, transparent: true, alphaTest: 0.01 })); this.figure.material.color.setScalar(1.25);
    for (const mesh of [this.arrow, this.figure]) { mesh.visible = false; mesh.renderOrder = 2; mesh.layers.enable(CRISP); scene.add(mesh); } this.arrow.position.y = this.figure.position.y = top + 0.0009; this.figure.matrixAutoUpdate = false;
  }
  /** What has to be drawn sharp. */
  readable(): Mesh[] { return [this.arrow, this.figure].filter((mesh) => mesh.visible); }

  update(dt: number, chair: number | undefined, left: Left | undefined, still: boolean): void {
    // It goes out at one player before it comes up at the next.
    const goal = chair !== undefined && chair === this.chair ? 1 : 0; this.shown += (goal - this.shown) * (1 - Math.exp(-(goal ? 9 : 16) * dt)); if (!goal && this.shown < 0.03) { this.shown = 0; this.chair = chair; if (chair !== undefined) this.put(this.at(chair)); }
    const text = left?.seconds === undefined ? '' : String(Math.ceil(left.seconds - 0.02)); this.arrow.visible = this.shown > 0.01; this.figure.visible = this.arrow.visible && this.written !== '' && text !== ''; if (!this.arrow.visible) return;
    const { uTint, uLeft, uShown, uTime } = this.arrow.material.uniforms, state = left?.state ?? 'fine', k = 1 - Math.exp(-5 * dt); (uTint!.value as Color).lerp(TINT[state], k); uLeft!.value += ((left?.share ?? 1) - uLeft!.value) * Math.min(1, k * 1.6); uShown!.value = this.shown; if (!still) uTime!.value += dt * (state === 'low' ? 1.9 : 1);
    this.figure.material.opacity = this.shown; if (goal && text && this.written !== text + state) this.write(text, state); if (goal) this.figure.visible = text !== '';
  }
  private put({ x, z, turn, long, wide, figure, from }: ReturnType<Pointer['at']>): void { this.arrow.position.x = x; this.arrow.position.z = z; this.arrow.rotation.y = turn; this.arrow.scale.set(wide, 1, long); this.arrow.material.uniforms.uLeft!.value = 1; 
    // The figure is drawn leaning, so that from your chair it stands upright: its lines run level, and its height straight away from you.
    const dx = figure.x - from.x, dz = figure.z - from.z, far = Math.max(0.01, Math.hypot(dx, dz)), { y } = this.figure.position; this.figure.matrix.makeBasis(across.set(figure.wide, 0, 0), up.set(0, 1, 0), down.set((-dx / far) * figure.long, 0, (-dz / far) * figure.long)).setPosition(figure.x, y, figure.z); this.figure.matrixWorldNeedsUpdate = true;
  }
  private write(text: string, state: Left['state']): void {
    const { pen } = this, { width: size } = pen.canvas; this.written = text + state; pen.clearRect(0, 0, size, size); pen.textAlign = 'center'; pen.textBaseline = 'alphabetic'; pen.font = `800 ${size * 0.92}px "Inter Tight", Inter, "Avenir Next", "Segoe UI", Roboto, system-ui, sans-serif`;
    const wide = pen.measureText(text).width, squeeze = Math.min(1, (size * 0.9) / wide); pen.save(); pen.translate(size / 2, size * 0.83); pen.scale(squeeze, 1); pen.shadowColor = 'rgba(0,0,0,.55)'; pen.shadowBlur = size * 0.05; pen.fillStyle = INK[state]; pen.fillText(text, 0, 0); pen.shadowColor = 'transparent'; pen.fillText(text, 0, 0); pen.restore(); this.texture.needsUpdate = true;
  }
  /** For tests: whom it points at, and what it says. */
  get says(): { chair: number | undefined; text: string } { return { chair: this.shown > 0.5 ? this.chair : undefined, text: this.figure.visible ? this.written.replace(/\D/g, '') : '' }; }
  dispose(): void { for (const mesh of [this.arrow, this.figure]) { mesh.geometry.dispose(); mesh.material.dispose(); mesh.removeFromParent(); } this.texture.dispose(); }
}
