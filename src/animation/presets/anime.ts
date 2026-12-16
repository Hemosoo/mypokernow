import { artOptions, cardDataUrl } from '../../rendering/cards';
import type { Rect, VisualCard } from '../../types';
import { getCinema, type ShotKind } from '../cinema';
import type { AnimationContext, AnimationPreset, TimelineTrack, VisualObject } from '../core/types';
import { object } from '../primitives/objects';
import { clamp, damped, easeOut, mix, range, rectCenter, smooth } from '../primitives/motion';
import { getPreset } from '../registry';
import { commonParameters, dealOrder, parameter, settleObject, track } from './shared';

/**
 * The Anime room's effects.
 *
 * The flop, turn and river are 3D shots made by the cinema (src/cinema), the WebGL
 * director in the lazily loaded 3D module: real scenes with bloom, depth of field,
 * a colour grade, speed lines and impact frames. Each plays in a frame over the
 * board that irises open like a film frame and blends into the table at its edges,
 * then a white cut returns to the table, where the real-size cards slam into their
 * slots with a shockwave and sparkles and come to rest exactly where the page shows
 * them. If the cinema has not loaded (or WebGL is unavailable), a regular showpiece
 * plays instead, so a hand is never held up.
 *
 * The deal is drawn in the page: cards dash to each seat leaving anime afterimages,
 * smeared along their motion, and a sword-slash streak cuts across each as it lands.
 */

function node(context: AnimationContext, style: Partial<CSSStyleDeclaration>, html = ''): HTMLDivElement {
  const element = document.createElement('div');
  Object.assign(element.style, { position: 'absolute', left: '0', top: '0', pointerEvents: 'none', opacity: '0' }, style);
  if (html) element.innerHTML = html;
  context.layer.append(element);
  return element;
}

/** A four-pointed sparkle, the anime "kira". */
const KIRA = '<svg viewBox="-10 -10 20 20" width="100%" height="100%"><path d="M0-10C1 -2 2 -1 10 0C2 1 1 2 0 10C-1 2-2 1-10 0C-2-1-1-2 0-10Z" fill="#fff"/></svg>';
/** A thin curved slash streak. */
const SLASH = (colour: string): string => `<svg viewBox="0 0 100 40" width="100%" height="100%" preserveAspectRatio="none"><path d="M2 34C30 8 70 2 98 6C70 9 34 17 2 34Z" fill="${colour}"/><path d="M8 31C34 11 66 5 94 7" stroke="#fff" stroke-width="1.4" fill="none" stroke-linecap="round"/></svg>`;

const seedOf = (cards: VisualCard[]): number => [...cards.map((card) => `${card.identity?.rank ?? ''}${card.identity?.suit ?? ''}`).join('')].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 2147483647, 7) || 7;

/** The shot's frame: a wide band across the middle of the table (the window's centre, at the board's height), kept inside the window. */
function shotFrame(context: AnimationContext): Rect {
  const cards = context.event.cards;
  const left = Math.min(...cards.map((c) => c.target.x)), right = Math.max(...cards.map((c) => c.target.x + c.target.width));
  const height = Math.max(...cards.map((c) => c.target.height));
  const vw = globalThis.innerWidth || 1280, vh = globalThis.innerHeight || 720;
  const width = clamp(Math.max((right - left) * 2.4, height * 7.4), Math.min(420, vw), vw * 0.9);
  const frameHeight = Math.min(vh * 0.64, width * 0.52);
  const x = clamp(vw / 2 - width / 2, 0, Math.max(0, vw - width)), y = clamp(context.center.y - frameHeight / 2, 0, Math.max(0, vh - frameHeight));
  return { x, y, width, height: frameHeight };
}

/**
 * A cinematic street: the shot over [0, cut], then the landing. `stagger` spaces the
 * flop's three landings.
 */
function cinematic(kind: ShotKind, fallback: string, cut: number, context: AnimationContext, stagger = 0.045): TimelineTrack[] {
  const { theme, event } = context;
  const cinema = getCinema();
  if (!cinema) return getPreset(fallback)!.build(context);
  const frame = shotFrame(context);
  const shot = cinema.shot({
    kind, frame, intensity: context.intensity, seed: seedOf(event.cards),
    accent: theme.table.trimColor, glow: theme.card.aura?.enabled ? theme.card.aura.color : theme.table.trimColor,
    cards: event.cards.map((card) => ({ face: cardDataUrl(card.identity, theme.card, artOptions(theme, card)), back: cardDataUrl(undefined, theme.card, artOptions(theme)), rect: card.target })),
  });
  if (!shot) return getPreset(fallback)!.build(context);

  const accent = theme.table.trimColor;
  // The table dims for the shot; the shot opens like a film frame, its edges melting into the table.
  const veil = node(context, { width: '100vw', height: '100vh', background: 'radial-gradient(ellipse at 50% 50%, rgba(0,0,0,.35), rgba(0,0,0,.78))' });
  context.layer.append(shot.canvas);
  Object.assign(shot.canvas.style, { opacity: '0', maskImage: 'radial-gradient(ellipse 58% 62% at 50% 50%, #000 66%, transparent 100%)', webkitMaskImage: 'radial-gradient(ellipse 58% 62% at 50% 50%, #000 66%, transparent 100%)' });
  // The cut's flash stays in the shot's frame and never goes full white: bright enough to read as a cut, gentle on the eyes.
  const flash = node(context, { left: `${frame.x}px`, top: `${frame.y}px`, width: `${frame.width}px`, height: `${frame.height}px`, background: 'radial-gradient(ellipse 60% 60% at 50% 50%, rgba(255,255,255,.9), rgba(255,255,255,0) 72%)', mixBlendMode: 'screen' });

  // The landing: each card slams into its slot with a shockwave ring and sparkles.
  const landings = event.cards.map((card, index) => {
    const visual = context.card(card), at = rectCenter(card.target);
    const ring = object(node(context, { width: `${card.target.width * 2.6}px`, height: `${card.target.width * 2.6}px`, borderRadius: '50%', border: `2px solid ${accent}`, boxShadow: `0 0 18px ${accent}, inset 0 0 12px ${accent}` }));
    const kira = Array.from({ length: 5 }, () => object(node(context, { width: '18px', height: '18px', filter: `drop-shadow(0 0 6px ${accent})` }, KIRA)));
    return { card, visual, at, ring, kira, start: cut + index * stagger };
  });

  const tracks: TimelineTrack[] = [];
  tracks.push({ start: 0, end: 1, update: (g) => {
    const open = smooth(range(g, 0, 0.09)), out = range(g, cut, cut + 0.05);
    veil.style.opacity = String(0.6 * open * (1 - range(g, cut + 0.02, cut + 0.22)));
    if (g <= cut + 0.06) {
      shot.render(range(g, 0, cut));
      const inset = (1 - open) * 50;
      shot.canvas.style.clipPath = `inset(${inset}% 0 ${inset}% 0)`;
      shot.canvas.style.opacity = String(1 - out);
    } else shot.canvas.style.opacity = '0';
    // The cut: a white flash that falls away as the cards land.
    const f = range(g, cut - 0.012, cut + 0.012) * (1 - range(g, cut + 0.012, cut + 0.14));
    flash.style.opacity = String(f * 0.6);
  }, cleanup: () => shot.dispose() });

  for (const landing of landings) {
    const { card, visual, at, ring, kira, start } = landing;
    tracks.push(track((g) => {
      const u = range(g, start, Math.min(1, start + 0.24));
      if (g < start) { visual.set({ x: card.target.x, y: card.target.y, opacity: 0 }); ring.set({ x: 0, y: 0, opacity: 0 }); for (const k of kira) k.set({ x: 0, y: 0, opacity: 0 }); return; }
      // Slam: from a little large and high, down onto the felt, then a short shake.
      const fall = easeOut(range(u, 0, 0.45));
      const shakeX = damped(range(u, 0.4, 1), 1) * card.target.width * 0.06;
      settleObject(visual, card, g, { x: at.x + shakeX, y: at.y - (1 - fall) * card.target.height * 0.35, z: (1 - fall) * 60, scale: mix(1.4, 1, fall), opacity: clamp(range(u, 0, 0.12) * 1.2) });
      const r = range(u, 0.35, 1), size = card.target.width * 2.6;
      ring.set({ x: at.x - size / 2, y: at.y - size / 2, scale: 0.2 + easeOut(r) * 0.9, opacity: (1 - r) * (r > 0 ? 1 : 0) });
      kira.forEach((k, i) => {
        const a = i / kira.length * Math.PI * 2 + 0.4, reach = card.target.height * (0.55 + 0.5 * easeOut(r));
        k.set({ x: at.x + Math.cos(a) * reach - 9, y: at.y + Math.sin(a) * reach * 0.8 - 9, rz: r * 120, scale: Math.sin(Math.PI * r) * (0.8 + (i % 2) * 0.5), opacity: Math.sin(Math.PI * r) });
      });
    }));
  }
  return tracks;
}

const cinemaParameters = (duration: number) => commonParameters(duration);

export const skyfallFlop: AnimationPreset = {
  id: 'flop.skyfall', name: 'Skyfall', category: 'flop', supportedEvents: ['flop'], duration: 3000, reducedMotion: 'immediate', cinema: true,
  description: 'A 3D shot: the camera dives through a field of glowing shards at dusk as three cards tumble out of the sky, flip and lock into a row; ribbons of light race after them; an impact frame; the cards slam into the felt.',
  parameters: cinemaParameters(3000),
  build: (context) => cinematic('flop', 'flop.grand', 0.66, context),
};

export const thunderReveal: AnimationPreset = {
  id: 'reveal.thunder', name: 'Thunder Drop', category: 'reveal', supportedEvents: ['turn', 'river'], duration: 2400, reducedMotion: 'immediate', cinema: true,
  description: 'A 3D shot in a storm: the card falls end over end through the clouds as lightning strikes twice, then slams onto the board.',
  parameters: cinemaParameters(2400),
  build: (context) => cinematic('turn', 'reveal.spotlight', 0.68, context),
};

export const finalStrikeReveal: AnimationPreset = {
  id: 'reveal.final-strike', name: 'Final Strike', category: 'reveal', supportedEvents: ['turn', 'river'], duration: 3200, reducedMotion: 'immediate', cinema: true,
  description: 'A slow-motion 3D hero shot: the camera circles the card as an aura pillar rises and ribbons spiral round it, the focus pulls onto the card, a whip-zoom and a double impact.',
  parameters: cinemaParameters(3200),
  build: (context) => cinematic('river', 'reveal.showdown', 0.7, context),
};

export const afterimageDeal: AnimationPreset = {
  id: 'deal.afterimage', name: 'Afterimage Deal', category: 'deal', supportedEvents: ['deal'], duration: 1700, reducedMotion: 'immediate',
  description: 'Cards dash to each seat in a blink, leaving anime afterimages and a smear of motion; a sword-slash streak cuts across each as it lands.',
  parameters: [...commonParameters(1700), parameter('stagger', 'Round stagger', 0.2, 0.6, 0.025, 0.42), parameter('ghosts', 'Afterimages', 0, 3, 1, 2)],
  build(context) {
    const p = context.parameters, order = dealOrder(context), count = context.event.cards.length, accent = context.theme.table.trimColor;
    const ghostCount = Math.round(p.ghosts ?? 2);
    return context.event.cards.flatMap((card) => {
      const visual = context.card(card), ghosts: VisualObject[] = Array.from({ length: ghostCount }, () => context.card(card));
      const slash = object(node(context, { width: `${card.target.width * 2}px`, height: `${card.target.width * 0.8}px`, filter: `drop-shadow(0 0 6px ${accent})` }, SLASH(accent)));
      const target = rectCenter(card.target), origin = context.event.origin;
      const start = count > 1 ? (order.get(card.id) ?? 0) / (count - 1) * p.stagger! : 0, flight = 1 - p.stagger!;
      const angle = Math.atan2(target.y - origin.y, target.x - origin.x) * 180 / Math.PI;
      const pose = (t: number) => {
        // A blink of a dash: almost all the travel happens in a few frames.
        const d = easeOut(range(t, 0.05, 0.42)) ** 0.6;
        const speed = Math.max(0, 1 - Math.abs(range(t, 0.05, 0.42) - 0.18) * 3.2);
        return { x: mix(origin.x, target.x, d), y: mix(origin.y, target.y, d), speed };
      };
      return [track((group) => {
        const t = range(group, start, start + flight);
        if (group < start) { visual.set({ x: origin.x, y: origin.y, opacity: 0 }); for (const g of ghosts) g.set({ x: origin.x, y: origin.y, opacity: 0 }); slash.set({ x: 0, y: 0, opacity: 0 }); return; }
        const now = pose(t);
        // Smear: stretched along the motion while it moves fast.
        settleObject(visual, card, t, { x: now.x, y: now.y, rz: now.speed * 4, scaleX: 1 + now.speed * 0.5, scaleY: 1 - now.speed * 0.18, opacity: clamp(range(t, 0, 0.06) * 2) });
        ghosts.forEach((ghost, i) => {
          const lag = pose(Math.max(0, t - 0.05 * (i + 1)));
          const fade = (0.5 - i * 0.18) * clamp(lag.speed * 2.2) * (t < 0.6 ? 1 : 0);
          ghost.set({ x: lag.x - card.target.width / 2, y: lag.y - card.target.height / 2, opacity: fade, scale: 1 - i * 0.04 });
        });
        // The slash cuts across the card as it lands.
        const s = range(t, 0.36, 0.7);
        slash.set({ x: target.x - card.target.width, y: target.y - card.target.width * 0.4, rz: angle * 0.15 - 18, scaleX: 0.3 + easeOut(s) * 0.9, opacity: Math.sin(Math.PI * s) });
      })];
    });
  },
};

export const animePresets: AnimationPreset[] = [afterimageDeal, skyfallFlop, thunderReveal, finalStrikeReveal];
