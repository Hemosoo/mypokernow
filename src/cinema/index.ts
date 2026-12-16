import { ACESFilmicToneMapping, SRGBColorSpace, Vector2, WebGLRenderer } from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { BokehPass } from 'three/examples/jsm/postprocessing/BokehPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import type { Cinema, ShotInput, ShotPlayer } from '../animation/cinema';
import { GradeShader } from './post';
import { SHOTS, type Shot } from './shots';

/**
 * The cinema: one WebGL renderer, reused for every shot, with a post-processing chain
 * of scene → bloom → depth of field → film grade (colour grade, chromatic aberration,
 * vignette, grain, speed lines, impact frames, letterbox). One shot plays at a time;
 * a shot asked for while another plays is declined and the preset plays a regular
 * effect instead. Rendering is capped at 1.5× so a big window stays smooth.
 */
export function createCinema(): Cinema & { passes(): { enabled: boolean }[] } {
  let renderer: WebGLRenderer | undefined;
  let composer: EffectComposer | undefined;
  let render: RenderPass | undefined, bloom: UnrealBloomPass | undefined, bokeh: BokehPass | undefined, grade: ShaderPass | undefined;
  let busy = false, broken = false;

  const ready = (): boolean => {
    if (renderer) return true;
    if (broken) return false;
    try {
      renderer = new WebGLRenderer({ antialias: false, alpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: false });
      renderer.outputColorSpace = SRGBColorSpace;
      renderer.toneMapping = ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.0;
      renderer.domElement.addEventListener('webglcontextlost', (event) => { event.preventDefault(); broken = true; });
      composer = new EffectComposer(renderer);
      return true;
    } catch {
      broken = true;
      return false;
    }
  };

  return {
    shot(input: ShotInput): ShotPlayer | undefined {
      if (busy || !input.cards.length || !ready() || !renderer || !composer) return undefined;
      const make = SHOTS[input.kind];
      let shot: Shot;
      try { shot = make(input); } catch { return undefined; }
      busy = true;
      const ratio = Math.min(1.5, globalThis.devicePixelRatio || 1);
      const width = Math.max(2, Math.round(input.frame.width)), height = Math.max(2, Math.round(input.frame.height));
      renderer.setPixelRatio(ratio);
      renderer.setSize(width, height, false);
      composer.setPixelRatio(ratio);
      composer.setSize(width, height);
      // The passes follow the shot's scene and camera.
      for (const pass of [...composer.passes]) composer.removePass(pass);
      render = new RenderPass(shot.scene, shot.camera);
      bloom = new UnrealBloomPass(new Vector2(width, height), 0.8, 0.45, 1.0);
      bokeh = new BokehPass(shot.scene, shot.camera, { focus: 10, aperture: 0.002, maxblur: 0.012 });
      grade = new ShaderPass(GradeShader);
      const u = grade.uniforms as Record<string, { value: unknown }>;
      (u.resolution!.value as Vector2).set(width * ratio, height * ratio);
      (u.lift!.value as { set(...v: number[]): void }).set(...shot.look.lift);
      (u.gain!.value as { set(...v: number[]): void }).set(...shot.look.gain);
      (u.impactTint!.value as { set(...v: number[]): void }).set(...shot.look.impactTint);
      u.saturation!.value = shot.look.saturation;
      composer.addPass(render); composer.addPass(bloom); composer.addPass(bokeh); composer.addPass(grade); composer.addPass(new OutputPass());
      const canvas = renderer.domElement;
      Object.assign(canvas.style, { position: 'absolute', left: `${input.frame.x}px`, top: `${input.frame.y}px`, width: `${width}px`, height: `${height}px`, pointerEvents: 'none' });
      let disposed = false;
      return {
        canvas,
        render(progress: number) {
          if (disposed || broken || !composer || !grade || !bloom || !bokeh) return;
          const frame = shot.update(Math.min(1, Math.max(0, progress)));
          const g = grade.uniforms as Record<string, { value: unknown }>;
          g.time!.value = progress * 3;
          g.speed!.value = frame.speed;
          (g.speedCentre!.value as Vector2).set(...frame.speedCentre);
          g.impact!.value = frame.impact;
          g.letterbox!.value = frame.letterbox;
          g.aberration!.value = frame.aberration;
          g.exposure!.value = frame.exposure;
          bloom.strength = frame.bloom;
          (bokeh.uniforms as Record<string, { value: number }>).focus!.value = frame.focus;
          (bokeh.uniforms as Record<string, { value: number }>).aperture!.value = frame.aperture;
          try { composer.render(); } catch { broken = true; }
        },
        dispose() {
          if (disposed) return;
          disposed = true;
          canvas.remove();
          shot.dispose();
          // Every pass made for this shot (render targets, materials) is freed with it.
          for (const pass of composer?.passes ?? []) (pass as { dispose?: () => void }).dispose?.();
          busy = false;
        },
      };
    },
    /** For the shot viewer: the post-processing passes, to switch off one at a time. */
    passes: () => composer?.passes ?? [],
    dispose() {
      composer?.dispose(); renderer?.dispose();
      renderer = undefined; composer = undefined;
    },
  };
}
