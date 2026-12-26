import { useEffect, useMemo, useRef, useState, type FocusEvent } from 'react';
import { colourwayOf, createDefaultLibrary, isBuiltIn, isOriginal } from '../themes/defaults';
import type { Settings, Theme } from '../types';
import { liveTableSupported } from '../preview/LiveTable';
import { getPreset, resolvePreset } from '../animation/registry';
import { resolveThemeAssets } from '../storage/assets';
import { ThemePreview } from './ThemePreview';

/**
 * Theme thumbnails that behave like a video site's: a still frame of the theme on
 * a real table, its length in the corner, and on hover (or keyboard focus) it fades
 * in and plays, muted, with a progress bar along the bottom. Leaving stops it and
 * goes back to the still. Every theme says its length, however it is played.
 *
 * Recordings come from scripts/capture-themes.mjs: the built-in themes exactly as
 * shipped, and Classic in each colourway. A theme someone changed, or made, has no
 * recording (it would show the wrong look): its still is drawn, and on hover the real
 * table plays it live. A room you sit in brings its own cards and table, so its
 * recording is right whatever else was changed.
 */
const mediaKey = (theme: Theme): string | undefined => {
  if (theme.scene) return `room-${theme.scene}`;
  if (!isBuiltIn(theme.id) || !isOriginal(theme)) return undefined;
  if (theme.id !== 'room-monte-carlo') return theme.id;
  const colourway = colourwayOf(theme)?.id;
  return colourway ? `${theme.id}.${colourway}` : undefined;
};
export const themeClip = (theme: Theme): string | undefined => { const key = mediaKey(theme); return key && `./media/theme-${key}.webm`; };
export const themePoster = (theme: Theme): string | undefined => { const key = mediaKey(theme); return key && `./media/theme-${key}.webp`; };

/** Whether hovering can play the theme: from its recording, or live. */
export const playable = (theme: Theme): boolean => Boolean(themeClip(theme)) || liveTableSupported();

/** Lengths of the recordings in seconds, from media/themes.json; fetched once. */
let lengths: Promise<Record<string, number>> | undefined;
function useLength(theme: Theme): number | undefined {
  const key = mediaKey(theme);
  const [length, setLength] = useState<number>();
  useEffect(() => {
    if (!key) return;
    let live = true;
    lengths ??= fetch('./media/themes.json').then((response) => (response.ok ? response.json() : {})).catch(() => ({}));
    void lengths.then((table) => { const value = table[key]; if (live && typeof value === 'number' && Number.isFinite(value)) setLength(value); });
    return () => { live = false; };
  }, [key]);
  return length;
}
const clock = (seconds: number): string => `${Math.floor(seconds / 60)}:${String(Math.max(0, Math.round(seconds % 60))).padStart(2, '0')}`;

/** React sets `muted` as a property only; Chrome needs the attribute to autoplay without a click. */
export function startMuted(video: HTMLVideoElement | null): void {
  if (!video) return;
  video.muted = true; video.defaultMuted = true; video.setAttribute('muted', '');
  void video.play?.()?.catch(() => { /* The still stays. */ });
}

/**
 * Hover-to-play for a card: a short pause before playing (so sweeping the pointer
 * across a grid doesn't start everything), and stop on leave or when focus moves out.
 */
export function useHoverPlay(enabled: boolean, delay = 350) {
  const [playing, setPlaying] = useState(false);
  const timer = useRef(0);
  const play = (): void => { window.clearTimeout(timer.current); timer.current = window.setTimeout(() => setPlaying(true), delay); };
  const stop = (): void => { window.clearTimeout(timer.current); setPlaying(false); };
  useEffect(() => () => window.clearTimeout(timer.current), []);
  useEffect(() => { if (!enabled) stop(); }, [enabled]);
  const bind = enabled ? {
    onMouseEnter: play, onMouseLeave: stop, onFocus: play,
    onBlur: (event: FocusEvent<HTMLElement>) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) stop(); },
  } : {};
  return { playing: enabled && playing, bind, toggle: (): void => { window.clearTimeout(timer.current); setPlaying((value) => !value); }, stop };
}

/** The part of the 1280 × 720 table a recording shows (scripts/capture-themes.mjs), so a live preview is framed the same. */
const VIEW = { x: 90, y: 6, width: 1100 };
interface Table { configure(theme: Theme, settings: Settings): void; rest(street: 'flop'): void; tour(again?: () => void): Promise<void> }

/** What a live preview takes besides its effects, in ms: putting the table ready and turning up the cards (three on the flop), then a moment to look at them. Measured. */
const AROUND = { flop: 670 + 900, river: 345 + 900 } as const;
/** A theme as its live preview plays it: a street that shuffles settles on one effect, so that its length is known before it starts. */
function rehearse(theme: Theme): { theme: Theme; length: number } {
  const animations = { ...theme.animations }; let length = 0;
  for (const street of ['flop', 'river'] as const) {
    const assigned = animations[street], preset = assigned.preset === 'random' ? resolvePreset('random', street, Math.random, [], theme) : getPreset(assigned.preset); if (!preset) continue;
    animations[street] = { preset: preset.id, parameters: assigned.preset === 'random' ? {} : assigned.parameters };
    const { duration = preset.duration, speed = 1 } = animations[street].parameters; length += AROUND[street] + duration / speed;
  }
  return { theme: { ...theme, animations }, length: length / 1000 };
}

/** A theme with no recording, played by the real table in a frame that exists only while it is watched. */
function LiveThumb({ theme, ready, onReady, onAgain }: { theme: Theme; ready: boolean; onReady: () => void; onAgain: () => void }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [scale, setScale] = useState(0);
  useEffect(() => {
    let live = true, timer = 0;
    const pause = (ms: number) => new Promise<void>((resolve) => { timer = window.setTimeout(resolve, ms); });
    setScale((frame.current?.parentElement?.clientWidth ?? 0) / VIEW.width);
    void (async () => {
      const dressed = await resolveThemeAssets(theme).catch(() => theme);
      const table = () => (frame.current?.contentWindow as (Window & { __pncReplica?: Table }) | null | undefined)?.__pncReplica;
      while (live && !table()) await pause(60);
      const replica = table(); if (!live || !replica) return;
      replica.configure(structuredClone(dressed), createDefaultLibrary().settings); replica.rest('flop');
      await pause(500); if (!live) return;
      onReady(); void replica.tour(() => { if (live) onAgain(); });
    })();
    return () => { live = false; window.clearTimeout(timer); };
    // The frame is made afresh for each theme (its key), so this runs once for it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return <iframe ref={frame} className={`thumb-live ${ready ? 'ready' : ''}`} src="./preview.html?embed=1" title={`${theme.name}, playing`} tabIndex={-1} aria-hidden="true"
    style={{ transform: `scale(${scale}) translate(${-VIEW.x}px, ${-VIEW.y}px)` }} />;
}

export function ThemeThumb({ theme, playing, motion, className = '' }: { theme: Theme; playing: boolean; motion: boolean; className?: string }) {
  const clip = motion ? themeClip(theme) : undefined;
  const poster = themePoster(theme);
  const recorded = useLength(theme);
  const [ready, setReady] = useState(false);
  const [time, setTime] = useState(0);
  const [failed, setFailed] = useState(false);
  const live = motion && !clip && liveTableSupported();
  const watching = Boolean((clip || live) && playing);
  useEffect(() => { if (!watching) { setReady(false); setTime(0); } }, [watching]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const rehearsal = useMemo(() => (live ? rehearse(theme) : undefined), [live, theme.id, theme.updatedAt]);
  const duration = (live ? rehearsal?.length : recorded) ?? 0;
  // A recording tells its own time; a live table is timed from the start of each pass.
  const since = useRef(0);
  useEffect(() => {
    if (!watching || !live || !ready) return; since.current = performance.now();
    const timer = window.setInterval(() => setTime(Math.min(duration, (performance.now() - since.current) / 1000)), 200); return () => window.clearInterval(timer);
  }, [watching, live, ready, duration]);
  return <span className={`thumb ${watching && ready ? 'playing' : ''} ${className}`}>
    {poster && !failed ? <img className="thumb-still" src={poster} alt="" loading="lazy" decoding="async" draggable={false} onError={() => setFailed(true)} /> : <ThemePreview theme={theme} />}
    {watching && live && rehearsal && <LiveThumb key={`${theme.id} ${theme.updatedAt}`} theme={rehearsal.theme} ready={ready} onReady={() => setReady(true)} onAgain={() => { since.current = performance.now(); setTime(0); }} />}
    {watching && clip && <video key={clip} ref={startMuted} className={ready ? 'ready' : ''} src={clip} poster={poster} autoPlay muted loop playsInline preload="auto" aria-hidden="true"
      onPlaying={() => setReady(true)} onTimeUpdate={(event) => setTime(event.currentTarget.currentTime)} />}
    {(clip || live) && duration > 0 && <span className="thumb-time" aria-hidden="true">{clock(watching && ready ? duration - time : duration)}</span>}
    {watching && ready && duration > 0 && <span className="thumb-progress" aria-hidden="true"><i style={{ width: `${Math.min(100, (time / duration) * 100)}%` }} /></span>}
  </span>;
}
