import { useEffect, useRef, useState, type FocusEvent } from 'react';
import { colourwayOf, isBuiltIn, isOriginal } from '../themes/defaults';
import type { Theme } from '../types';
import { ThemePreview } from './ThemePreview';

/**
 * Theme thumbnails that behave like a video site's: a still frame of the theme on
 * a real table, its length in the corner, and on hover (or keyboard focus) the
 * recording itself fades in and plays, muted, with a progress bar along the bottom.
 * Leaving stops it and goes back to the still.
 *
 * Recordings come from scripts/capture-themes.mjs: the built-in themes exactly as
 * shipped, and Classic in each colourway. A theme someone changed, or made, has no
 * recording (it would show the wrong look), so it keeps its drawn preview.
 */
const mediaKey = (theme: Theme): string | undefined => {
  if (!isBuiltIn(theme.id) || !isOriginal(theme)) return undefined;
  if (theme.id !== 'room-monte-carlo') return theme.id;
  const colourway = colourwayOf(theme)?.id;
  return colourway ? `${theme.id}.${colourway}` : undefined;
};
export const themeClip = (theme: Theme): string | undefined => { const key = mediaKey(theme); return key && `./media/theme-${key}.webm`; };
export const themePoster = (theme: Theme): string | undefined => { const key = mediaKey(theme); return key && `./media/theme-${key}.webp`; };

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

export function ThemeThumb({ theme, playing, motion, className = '' }: { theme: Theme; playing: boolean; motion: boolean; className?: string }) {
  const clip = motion ? themeClip(theme) : undefined;
  const poster = themePoster(theme);
  const length = useLength(theme);
  const [ready, setReady] = useState(false);
  const [time, setTime] = useState(0);
  const [failed, setFailed] = useState(false);
  const watching = Boolean(clip && playing);
  useEffect(() => { if (!watching) { setReady(false); setTime(0); } }, [watching]);
  const duration = length ?? 0;
  return <span className={`thumb ${watching && ready ? 'playing' : ''} ${className}`}>
    {poster && !failed ? <img className="thumb-still" src={poster} alt="" loading="lazy" decoding="async" draggable={false} onError={() => setFailed(true)} /> : <ThemePreview theme={theme} />}
    {watching && <video key={clip} ref={startMuted} className={ready ? 'ready' : ''} src={clip} poster={poster} autoPlay muted loop playsInline preload="auto" aria-hidden="true"
      onPlaying={() => setReady(true)} onTimeUpdate={(event) => setTime(event.currentTarget.currentTime)} />}
    {clip && duration > 0 && <span className="thumb-time" aria-hidden="true">{clock(watching && ready ? duration - time : duration)}</span>}
    {watching && ready && duration > 0 && <span className="thumb-progress" aria-hidden="true"><i style={{ width: `${Math.min(100, (time / duration) * 100)}%` }} /></span>}
  </span>;
}
