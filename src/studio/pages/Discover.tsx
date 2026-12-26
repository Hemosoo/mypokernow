import { useEffect, useRef, useState } from 'react';
import { getPreset } from '../../animation/registry';
import { builtInThemes } from '../../themes/defaults';
import type { Street } from '../../types';
import { BeforeAfter, useCompareSource } from '../BeforeAfter';
import { familyOf } from '../../themes/family';
import { MOOD_LABEL, STREETS, choicesFor, clipUrl, moodOf, posterUrl, presetName, seconds } from '../catalog';
import type { Studio } from '../studio-types';
import { ThemePreview } from '../ThemePreview';
import { playable, ThemeThumb, useHoverPlay } from '../ThemeThumb';
import type { Theme } from '../../types';
import { Icon } from '../ui';

const FEATURED: { id: string; street: Street }[] = [
  { id: 'flop.grand', street: 'flop' }, { id: 'reveal.showdown', street: 'river' }, { id: 'reveal.crystallization', street: 'turn' }, { id: 'deal.orbit', street: 'deal' },
];
/** The effects shelf shows what the theme in use can play: the house's best, or a world's own moves. The Salon plays none. */
function shelfFor(theme: Theme): { id: string; street: Street }[] {
  const family = familyOf(theme); if (family === 'salon') return []; if (family === 'house') return FEATURED;
  const own = STREETS.flatMap((street) => choicesFor(theme, street).map((preset) => ({ id: preset.id, street })));
  return own.filter((item, index) => own.findIndex((other) => other.id === item.id) === index);
}
const VISITED = 'pnc.studio.visited';
const seen = (): boolean => { try { return localStorage.getItem(VISITED) === '1'; } catch { return false; } };

/** A row that moves sideways by its own arrows, a swipe or the keyboard, and so needs no scroll bar. */
function useShelf(motion: boolean) {
  const row = useRef<HTMLDivElement>(null);
  const [ends, setEnds] = useState({ atStart: true, atEnd: false });
  useEffect(() => {
    const element = row.current; if (!element) return;
    const look = () => {
      const atStart = element.scrollLeft <= 2, atEnd = element.scrollLeft + element.clientWidth >= element.scrollWidth - 2;
      setEnds((was) => was.atStart === atStart && was.atEnd === atEnd ? was : { atStart, atEnd });
    };
    look(); element.addEventListener('scroll', look, { passive: true });
    const watch = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(look); watch?.observe(element);
    return () => { element.removeEventListener('scroll', look); watch?.disconnect(); };
  }, []);
  const move = (way: 1 | -1) => row.current?.scrollBy({ left: way * row.current.clientWidth * 0.8, behavior: motion ? 'smooth' : 'auto' });
  return { row, move, ...ends };
}

export function Discover({ studio }: { studio: Studio }) {
  const { library, theme } = studio;
  const [chapter, setChapter] = useState(-1);
  const compare = useCompareSource();
  const shelf = useShelf(studio.motionAllowed);
  const [seek, setSeek] = useState<{ frame: number; at: number } | undefined>();
  const [returning] = useState(seen);
  const [guide, setGuide] = useState(!returning);
  useEffect(() => { try { localStorage.setItem(VISITED, '1'); } catch { /* A convenience only. */ } }, []);
  const recent = library.settings.recent.map((id) => library.themes.find((item) => item.id === id)).filter((item): item is NonNullable<typeof item> => Boolean(item) && item!.id !== theme.id).slice(0, 3);
  const tryEffect = (id: string, street: Street) => { studio.goTo('effects'); studio.setStreet(street); window.setTimeout(() => studio.tryPreset(id, street), 0); };
  const effects = shelfFor(theme), pet = theme.companion?.kind;
  const previewTheme = (id: string) => { studio.goTo('themes'); if (id !== theme.id) studio.previewTheme(id); };

  return <div className="discover">
    {returning && <section className="continue" aria-label="Continue">
      <ThemePreview theme={studio.display} detail="table" className="continue-art" />
      <div className="continue-text"><small>Continue with</small><b>{theme.name}</b></div>
      <div className="continue-actions">
        {theme.scene ? <button type="button" className="secondary-button" onClick={() => studio.goTo('room')}><Icon name="room" size={15} />Room settings</button> : <>
          <button type="button" className="secondary-button" onClick={() => studio.goTo('appearance')}><Icon name="brush" size={15} />Appearance</button>
          <button type="button" className="secondary-button" onClick={() => studio.goTo('effects')}><Icon name="spark" size={15} />Effects</button></>}
        {pet && <button type="button" className="secondary-button" onClick={() => studio.goTo('companion')}><Icon name="paw" size={15} />{pet === 'cat' ? 'Cat' : 'Puppy'}</button>}
      </div>
      {recent.length > 0 && <div className="continue-recent"><small>Recent</small>{recent.map((item) => <button type="button" key={item.id} className="chip-button" onClick={() => studio.applyTheme(item.id)} title={`Use ${item.name}`}>{item.name}</button>)}</div>}
    </section>}

    <section className="hero">
      <div className="hero-copy">
        <span className="eyebrow">PokerNow Customizer</span>
        <h1>Your PokerNow table, <em>reimagined.</em></h1>
        <p>Themes, card art, cinematic deals and a table puppy or cat, for the game you already play. Drag the line to compare the same hand with and without.</p>
        <div className="hero-actions">
          <button type="button" className="primary-button large" onClick={() => studio.goTo('themes')}>Browse themes<Icon name="chevron" size={16} /></button>
          <button type="button" className="ghost-button large" onClick={() => studio.goTo(theme.scene ? 'room' : 'appearance')}>{theme.scene ? `Set up ${theme.name}` : `Customize ${theme.name}`}</button>
        </div>
        <ul className="promise">
          <li><Icon name="check" size={15} />The game, cards and results never change</li>
          <li><Icon name="check" size={15} />Names, stacks, bets and buttons stay where PokerNow puts them</li>
        </ul>
      </div>
      <div className="hero-compare">
        <div className="compare-frame"><BeforeAfter active={studio.page === 'discover'} onChapter={setChapter} seek={seek} source={compare} /></div>
        <div className="chapters">
          {compare.chapters.length > 0 && <div className="chapter-buttons" role="group" aria-label="Jump to a moment">
            {compare.chapters.map((item, index) => <button type="button" key={item.label} className={chapter === index ? 'on' : ''} aria-pressed={chapter === index} onClick={() => setSeek({ frame: item.frame, at: Date.now() })}>{item.label}</button>)}
          </div>}
          <p aria-live="polite">{chapter >= 0 && compare.chapters[chapter] ? compare.chapters[chapter]!.text : compare.source === 'pokernow' ? 'A real hand on PokerNow, recorded twice at once: without the extension, and with it.' : 'PokerNow’s standard table, recreated, beside the Puppy theme. Blinds go in and the hand begins.'}</p>
        </div>
      </div>
    </section>

    {guide && <section className="quickstart" aria-label="Getting started">
      <ol>
        <li><span>1</span><div><b>Pick a theme</b><p>Each one is a complete look: deck, felt, room and effects.</p></div></li>
        <li><span>2</span><div><b>Make it yours</b><p>Change its cards, colours and effects. Everything saves as you go.</p></div></li>
        <li><span>3</span><div><b>Play on PokerNow</b><p>Open a game. Switch it off any time with the PokerNow switch, top right.</p></div></li>
      </ol>
      <button type="button" className="icon-button" aria-label="Hide getting started" onClick={() => setGuide(false)}><Icon name="close" size={16} /></button>
    </section>}

    <section className="shelf" aria-labelledby="shelf-themes">
      <header className="shelf-head"><h2 id="shelf-themes">Themes</h2><div className="shelf-tools">
        <button type="button" className="icon-button back" aria-label="Earlier themes" disabled={shelf.atStart} onClick={() => shelf.move(-1)}><Icon name="chevron" size={16} /></button>
        <button type="button" className="icon-button" aria-label="More themes" disabled={shelf.atEnd} onClick={() => shelf.move(1)}><Icon name="chevron" size={16} /></button>
        <button type="button" className="text-button" onClick={() => studio.goTo('themes')}>See all<Icon name="chevron" size={14} /></button>
      </div></header>
      <div className="theme-row" ref={shelf.row}>
        {builtInThemes.map((room) => {
          const item = library.themes.find((candidate) => candidate.id === room.id) ?? room;
          return <ThemeTile key={item.id} item={item} note={item.id === theme.id ? 'In use' : room.description ?? ''} active={item.id === theme.id} motion={studio.motionAllowed} onPick={() => previewTheme(item.id)} />;
        })}
      </div>
    </section>

    {effects.length > 0 && <section className="shelf" aria-labelledby="shelf-effects">
      <header className="shelf-head"><h2 id="shelf-effects">{familyOf(theme) === 'house' ? 'Cinematic effects' : `How ${theme.name} plays`}</h2><button type="button" className="text-button" onClick={() => studio.goTo('effects')}>All effects<Icon name="chevron" size={14} /></button></header>
      <div className="effect-row">{effects.map((item) => <FeaturedEffect key={item.id} id={item.id} street={item.street} motion={studio.motionAllowed} onTry={() => tryEffect(item.id, item.street)} />)}</div>
    </section>}

    <section className="companion-promo" aria-labelledby="promo-title">
      <PromoClip motion={studio.motionAllowed} />
      <div className="promo-copy">
        <span className="eyebrow">Puppy and Cat Café</span>
        <h2 id="promo-title">A puppy or a cat who deals for you</h2>
        <p>The puppy trots to the deck, paws out each card, noses the flop across the felt and fetches the turn. The cat flicks out the deal, bats a ball of yarn across the flop and pounces on the river. Both nap when someone tanks and always rest clear of cards, chips and names.</p>
        <div className="button-row">
          <button type="button" className="primary-button" onClick={() => previewTheme('room-puppy')}><Icon name="paw" size={15} />See Puppy</button>
          <button type="button" className="secondary-button" onClick={() => previewTheme('room-cat')}><Icon name="paw" size={15} />See Cat Café</button>
        </div>
      </div>
    </section>
  </div>;
}

/** A theme on the shelf: its still, and its recording playing while the pointer rests on it. */
function ThemeTile({ item, note, active, motion, onPick }: { item: Theme; note: string; active: boolean; motion: boolean; onPick: () => void }) {
  const { playing, bind } = useHoverPlay(motion && playable(item));
  return <button type="button" className={`theme-tile ${active ? 'active' : ''} ${playing ? 'watching' : ''}`} onClick={onPick} aria-label={`Preview ${item.name}`} {...bind}>
    <ThemeThumb theme={item} playing={playing} motion={motion} /><span><b>{item.name}</b><small>{note}</small></span></button>;
}

function FeaturedEffect({ id, street, motion, onTry }: { id: string; street: Street; motion: boolean; onTry: () => void }) {
  const preset = getPreset(id);
  const [watching, setWatching] = useState(false);
  if (!preset) return null;
  return <button type="button" className="effect-tile" onClick={onTry} onMouseEnter={() => setWatching(true)} onMouseLeave={() => setWatching(false)} onFocus={() => setWatching(true)} onBlur={() => setWatching(false)}
    aria-label={`Try ${presetName(preset)} on the ${street}`}>
    <span className="effect-media"><img src={posterUrl(id)} alt="" loading="lazy" draggable={false} />
      {watching && motion && <video ref={(video) => { if (video) { video.muted = true; video.setAttribute('muted', ''); void video.play?.()?.catch(() => {}); } }} src={clipUrl(id)} muted loop playsInline autoPlay aria-hidden="true" />}
      <span className="effect-play"><Icon name="play" size={14} /></span></span>
    <span className="effect-text"><b>{presetName(preset)}</b><small>{MOOD_LABEL[moodOf(preset)]} · {street === 'deal' ? 'Deal' : street[0]!.toUpperCase() + street.slice(1)} · {seconds(preset.duration)}</small></span>
  </button>;
}

/** The puppy clip plays only while it is on screen. */
function PromoClip({ motion }: { motion: boolean }) {
  const video = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const element = video.current;
    if (!element || !motion || typeof IntersectionObserver === 'undefined') return;
    element.muted = true; element.setAttribute('muted', '');
    const observer = new IntersectionObserver(([entry]) => { if (entry?.isIntersecting) void element.play?.()?.catch(() => {}); else element.pause?.(); }, { threshold: 0.3 });
    observer.observe(element);
    return () => observer.disconnect();
  }, [motion]);
  return <div className="promo-media"><video ref={video} src={clipUrl('deal.puppy')} poster={posterUrl('deal.puppy')} muted loop playsInline preload="metadata" aria-label="The puppy dealing the hole cards" /></div>;
}
