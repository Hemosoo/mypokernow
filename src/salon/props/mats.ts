import { CanvasTexture, LinearMipmapLinearFilter, Mesh, MeshStandardMaterial, PlaneGeometry, SRGBColorSpace, type Group } from 'three';
import { CRISP } from './cards';

/** A leather mat, in metres. `strip` is the part below the cards, with the owner's name on it. */
export const MAT = { margin: 0.011, strip: 0.026, /** How much higher cards lie on it than on the cloth. */ high: 0.0016 } as const;

/**
 * Somebody's own cards, once they lie open, lie on a small leather mat with their name on it.
 * The community cards lie on the bare cloth. So nobody has to work out which cards belong to
 * the board and which to a hand, even where the two are close together.
 */
export class Mats {
  private readonly mats = new Map<number, { mesh: Mesh<PlaneGeometry, MeshStandardMaterial>; texture: CanvasTexture; pen: CanvasRenderingContext2D; written: string; shown: number; wanted: boolean }>();
  constructor(private readonly document: Document, private readonly scene: Group, private readonly top: number, private readonly anisotropy: number) {}

  /** Put one down at (x, z) for a hand of this size, or take it away. */
  lay(chair: number, hand: { x: number; z: number; wide: number; high: number; name: string } | undefined): void {
    let mat = this.mats.get(chair); if (!hand) { if (mat) mat.wanted = false; return; }
    if (!mat) {
      const canvas = this.document.createElement('canvas'), texture = new CanvasTexture(canvas); texture.colorSpace = SRGBColorSpace; texture.anisotropy = this.anisotropy; texture.minFilter = LinearMipmapLinearFilter;
      const mesh = new Mesh(new PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new MeshStandardMaterial({ map: texture, transparent: true, roughness: 0.82, metalness: 0, envMapIntensity: 0.35 }));
      mesh.receiveShadow = true; mesh.renderOrder = 1; mesh.layers.enable(CRISP); this.scene.add(mesh); mat = { mesh, texture, pen: canvas.getContext('2d')!, written: '', shown: 0, wanted: false }; this.mats.set(chair, mat);
    }
    const wide = hand.wide + MAT.margin * 2, high = hand.high + MAT.margin * 2 + MAT.strip; mat.mesh.position.set(hand.x, this.top + 0.0002, hand.z + MAT.strip / 2); mat.mesh.scale.set(wide, 1, high); mat.wanted = true;
    const text = `${hand.name}|${wide.toFixed(3)}|${high.toFixed(3)}`; if (mat.written !== text) { mat.written = text; this.paint(mat.pen, hand.name, wide, high); mat.texture.dispose(); mat.texture.needsUpdate = true; }
  }
  private paint(pen: CanvasRenderingContext2D, name: string, wide: number, high: number): void {
    const dots = 4200, w = Math.round(wide * dots), h = Math.round(high * dots), { canvas } = pen, r = 0.009 * dots, line = 0.0011 * dots, frame = (inset: number, round: number): void => { pen.beginPath(); pen.roundRect(inset, inset, w - inset * 2, h - inset * 2, round); };
    canvas.width = w; canvas.height = h; pen.clearRect(0, 0, w, h);
    frame(1, r); const leather = pen.createLinearGradient(0, 0, 0, h); leather.addColorStop(0, '#2b0d10'); leather.addColorStop(1, '#1d080b'); pen.fillStyle = leather; pen.fill();
    pen.lineWidth = line * 1.5; pen.strokeStyle = '#d9ad5b'; frame(line * 1.6, r * 0.86); pen.stroke();
    // The name, as large as the strip allows and never wider than the mat.
    pen.fillStyle = '#f0cf8a'; pen.textAlign = 'center'; pen.textBaseline = 'middle'; const size = MAT.strip * dots * 0.74, room = w - 0.018 * dots; pen.font = `700 ${size}px "PNC Sans", Inter, system-ui, sans-serif`;
    let text = name; if (pen.measureText(text).width > room * 1.35) { while (text.length > 2 && pen.measureText(`${text}…`).width > room * 1.35) text = text.slice(0, -1); text = `${text.trimEnd()}…`; } pen.fillText(text, w / 2, h - (MAT.strip * 0.5 + MAT.margin * 0.42) * dots, room);
  }
  update(dt: number): void {
    for (const mat of this.mats.values()) { const goal = mat.wanted ? 1 : 0; mat.shown += (goal - mat.shown) * (1 - Math.exp(-(goal ? 9 : 12) * dt)); if (Math.abs(goal - mat.shown) < 0.01) mat.shown = goal; mat.mesh.visible = mat.shown > 0; mat.mesh.material.opacity = mat.shown; }
  }
  /** What has to be drawn sharp. */
  readable(): Mesh[] { return [...this.mats.values()].filter(({ shown }) => shown > 0).map(({ mesh }) => mesh); }
  get laid(): number[] { return [...this.mats].filter(([, { wanted }]) => wanted).map(([chair]) => chair); }
  dispose(): void { for (const { mesh, texture } of this.mats.values()) { mesh.removeFromParent(); mesh.geometry.dispose(); mesh.material.dispose(); texture.dispose(); } this.mats.clear(); }
}
