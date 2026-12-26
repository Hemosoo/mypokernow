import { useEffect, useRef, useState, type FocusEvent } from 'react';
import { COMPANION_STAND_IN as USUAL } from '../../animation/core/coordinator';
import { getPreset, type AnimationPreset } from '../../animation/registry';
import { familyOf } from '../../themes/family';
import type { Street, TableMotif, WinSize } from '../../types';
import {
  MOOD_LABEL, STREETS, assignmentLabel, choicesFor, clipUrl, moodOf, posterUrl, presetName, seconds, streetLower, streetShort,
} from '../catalog';
import type { Studio } from '../studio-types';
import { Disclosure, Icon, Range, Section, Segmented, Toggle } from '../ui';

/** React sets `muted` as a property only; Chrome needs the attribute to autoplay before a click. */
function startMuted(video: HTMLVideoElement | null): void {
  if (!video) return;
  video.muted = true;
  video.defaultMuted = true;
  video.setAttribute('muted', '');
  void video.play?.()?.catch(() => { /* The poster stays; nothing else depends on the clip. */ });
}

/**
 * Classic, Neon and Chrome share one set of effects and choose among them. Every other theme
 * plays the moves made for it, so its page shows those and nothing to choose from elsewhere.
 */
export function EffectsPage({ studio }: { studio: Studio }) {
  return familyOf(studio.theme) === 'house' ? <EffectPicker studio={studio} /> : <OwnMoves studio={studio} />;
}

function OwnMoves({ studio }: { studio: Studio }) {
  const { theme } = studio, pet = theme.companion?.kind;
  return <div className="page effects-page">
    <header className="page-head"><h2>Effects</h2><p>{pet ? `The ${pet} deals and turns every card in ${theme.name}.` : `${theme.name} has moves of its own, made for its cards and table.`}</p></header>
    <Section title="Cards" id="moves-title"><div className="move-list" aria-labelledby="moves-title">{STREETS.map((street) => <Move key={street} street={street} studio={studio} />)}</div></Section>
    <Section title="Wins"><WinPanel studio={studio} /></Section>
  </div>;
}

/** One street's move: watch it, play it, tune it, and pick between them where the theme has two. */
function Move({ street, studio }: { street: Street; studio: Studio }) {
  const { theme } = studio, choices = choicesFor(theme, street), assignment = theme.animations[street], preset = choices.find((item) => item.id === assignment.preset) ?? choices[0]!;
  const { watching, ready, setReady, bind } = useWatch(studio.motionAllowed);
  const live = studio.playing && studio.nowPlaying?.street === street && !studio.nowPlaying.win;
  return <article className={`move ${live ? 'live' : ''}`} {...bind}>
    <button type="button" className="fx-media move-media" onClick={() => { studio.setStreet(street); studio.playStreet(street); }} aria-label={`Play the ${streetLower(street)}: ${presetName(preset)}`}>
      <img src={posterUrl(preset.id)} alt="" loading="lazy" decoding="async" draggable={false} />
      {watching && <video key={preset.id} ref={startMuted} className={ready ? 'ready' : ''} src={clipUrl(preset.id)} autoPlay muted loop playsInline preload="auto" aria-hidden="true" onPlaying={() => setReady(true)} />}
      <span className="move-play" aria-hidden="true"><Icon name="play" size={14} /></span>
    </button>
    <div className="move-text"><span className="eyebrow">{streetShort(street)} · {seconds(preset.duration)}</span><b>{presetName(preset)}</b><small>{preset.description}</small></div>
    {choices.length > 1 && <Segmented label={`${streetShort(street)} effect`} size="small" value={preset.id} options={choices.map((item) => [item.id, presetName(item)] as const)}
      onChange={(id) => { studio.equipPreset(id, street); studio.setStreet(street); studio.playStreet(street); }} />}
    {preset.parameters.length > 0 && <FineTune preset={preset} street={street} studio={studio} />}
  </article>;
}

function FineTune({ preset, street, studio }: { preset: AnimationPreset; street: Street; studio: Studio }) {
  const { parameters } = studio.theme.animations[street];
  return <Disclosure title="Fine-tune">
    {preset.parameters.map((parameter) => <Range key={parameter.key} label={parameter.label} value={parameters[parameter.key] ?? parameter.default}
      min={parameter.min} max={parameter.max} step={parameter.step} unit={parameter.unit} onChange={(value) => studio.setParameter(parameter.key, value, street)} />)}
    <button type="button" className="text-button" onClick={() => studio.resetParameters(street)}><Icon name="reset" size={14} />Reset to default tuning</button>
  </Disclosure>;
}

/** Plays a clip while the pointer or the keyboard rests on its card. */
function useWatch(motion: boolean) {
  const [watching, setWatching] = useState(false), [ready, setReady] = useState(false), timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const watch = (): void => { clearTimeout(timer.current); timer.current = setTimeout(() => setWatching(true), 140); };
  const stop = (): void => { clearTimeout(timer.current); setWatching(false); setReady(false); };
  useEffect(() => () => clearTimeout(timer.current), []);
  return { watching: watching && motion, ready, setReady, bind: { onMouseEnter: watch, onMouseLeave: stop, onFocus: watch,
    onBlur: (event: FocusEvent<HTMLElement>) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) stop(); } } };
}

function EffectPicker({ studio }: { studio: Studio }) {
  const { theme, street, library } = studio;
  const favorites = library.settings.favorites;
  const [focused, setFocused] = useState<string | undefined>();
  const [winTab, setWinTab] = useState(false);
  // What each street ran before Shuffle took over, to restore it when Shuffle is turned off.
  const before = useRef<Partial<Record<Street, string>>>({});
  const assignment = theme.animations[street];
  const shuffle = assignment.preset === 'random';
  const available = choicesFor(theme, street);
  const detail = getPreset(focused && available.some((preset) => preset.id === focused) ? focused : shuffle ? '' : assignment.preset);
  const pool = available.filter((preset) => favorites.includes(preset.id));

  const chooseStreet = (item: Street): void => { setWinTab(false); setFocused(undefined); studio.setStreet(item); studio.playStreet(item); };
  const setShuffle = (on: boolean): void => {
    const current = theme.animations[street].preset;
    if (on && current !== 'random') before.current[street] = current;
    studio.equipPreset(on ? 'random' : before.current[street] ?? USUAL[street], street);
  };
  const tryOn = (preset: AnimationPreset): void => { setFocused(preset.id); studio.tryPreset(preset.id, street); };
  const equip = (preset: AnimationPreset): void => { setFocused(preset.id); studio.equipPreset(preset.id, street); studio.playStreet(street); };

  return <div className="page effects-page">
    <header className="page-head"><h2>Effects</h2><p>How the cards arrive at each moment of the hand.</p></header>

    <div className="event-tabs" role="tablist" aria-label="Moment of the hand">
      {STREETS.map((item) => {
        const label = assignmentLabel(theme, item);
        const on = !winTab && street === item;
        return <button type="button" role="tab" key={item} aria-selected={on} className={`event-tab ${on ? 'on' : ''}`} onClick={() => chooseStreet(item)}>
          <span className="event-name">{streetShort(item)}</span>
          <span className="event-effect" title={label.name}>{label.shuffle ? <><Icon name="shuffle" size={13} />Shuffle</> : <i>{label.name}</i>}</span>
        </button>;
      })}
      <button type="button" role="tab" aria-selected={winTab} className={`event-tab ${winTab ? 'on' : ''}`} onClick={() => setWinTab(true)}>
        <span className="event-name">Win</span>
        <span className="event-effect">{WIN_SIZE_NAME[library.settings.effects.winSize]}</span>
      </button>
    </div>

    {winTab ? <WinPanel studio={studio} /> : <>

    <div className="shuffle-line">
      <Icon name="shuffle" size={18} />
      <span><b>Shuffle the {streetLower(street)}</b><small>{pool.length ? `A random pick from your ${pool.length} favorite${pool.length === 1 ? '' : 's'}, each hand` : 'A different effect each hand. Heart some to choose from those.'}</small></span>
      <Toggle label={`Shuffle the ${streetLower(street)}`} checked={shuffle} onChange={setShuffle} />
    </div>

    <div className="fx-grid">{available.map((preset) => <EffectCard key={preset.id} preset={preset} studio={studio} focused={detail?.id === preset.id}
      equipped={assignment.preset === preset.id} onTry={() => tryOn(preset)} onEquip={() => equip(preset)} />)}</div>

    {detail && <EffectDetail preset={detail} studio={studio} equipped={assignment.preset === detail.id} onTry={() => tryOn(detail)} onEquip={() => equip(detail)} />}
    </>}
  </div>;
}

const WIN_SIZE_NAME: Record<WinSize, string> = { quiet: 'Quiet', balanced: 'Balanced', loud: 'Loud' };
/** The steps of a win, smallest to biggest. Each plays on the preview table. */
const WIN_STEPS: { step: 1 | 2 | 3 | 4 | 5; name: string; note: string }[] = [
  { step: 1, name: 'Small pot', note: 'The chips slide over and the name plate glows softly.' },
  { step: 2, name: 'Medium pot', note: 'A sweep of light crosses the felt and the plate shines.' },
  { step: 3, name: 'Big pot', note: 'The room dims, a spotlight finds the winner, chips fountain over and the room’s flourish plays.' },
  { step: 4, name: 'All-in won', note: 'The winning cards light up for a beat before the chips move.' },
  { step: 5, name: 'You won', note: 'A banner under the board names your hand and what you won.' },
];
/** Each room's own flourish for a big pot. */
const FLOURISH: Partial<Record<TableMotif, string>> = {
  classic: 'flakes of gold leaf', neon: 'a glitch across the table and gold leaf', sakura: 'a gust of petals', arcade: 'a pixel score counting up, and stars',
  rain: 'a WINNER sign buzzing on', breach: 'an ACCESS GRANTED stamp and a glitch', puppy: 'the puppy’s victory leap and dance', cat: 'the cat’s pounce, then a purring loaf by the chips',
};

function WinPanel({ studio }: { studio: Studio }) {
  const effects = studio.library.settings.effects, motif = studio.theme.table.motif;
  const live = studio.playing ? studio.nowPlaying?.win : undefined;
  const capped = (step: number): string | undefined => {
    if (!effects.celebrations) return 'Winner celebrations are off in Settings: only the chips move.';
    if (effects.winSize === 'quiet' && (step === 3 || step === 4)) return 'Quiet keeps this to a sweep of light.';
    if (!effects.othersWins && step < 5) return 'Other players’ wins are kept to the chips sliding over.';
    return undefined;
  };
  return <div className="win-panel">
    <p className="win-lede">A win grows with what happened, and your own wins count most. In {studio.theme.name}, a big pot brings {FLOURISH[motif] ?? FLOURISH.classic}.</p>
    <ol className="win-steps">
      {WIN_STEPS.map((item) => {
        const note = capped(item.step);
        return <li key={item.step} className={`win-step ${live === item.step ? 'live' : ''} ${item.step === 5 ? 'yours' : ''}`}>
          <span className="win-number" aria-hidden="true">{item.step}</span>
          <span className="win-text"><b>{item.name}</b><small>{item.note}</small>{note && <small className="win-capped">{note}</small>}</span>
          <button type="button" className="secondary-button small" onClick={() => studio.playWin(item.step)} aria-label={`Play: ${item.name}`}><Icon name="play" size={14} />Play</button>
        </li>;
      })}
    </ol>
    <div className="field"><span className="label">Size</span>
      <Segmented label="Win size" value={effects.winSize} options={[['quiet', 'Quiet'], ['balanced', 'Balanced'], ['loud', 'Loud']]} onChange={(winSize) => studio.setting('effects', { ...effects, winSize })} /></div>
    <div className="shuffle-line">
      <Icon name="spark" size={18} />
      <span><b>Celebrate other players’ wins</b><small>Off, theirs keep to the chips sliding over; yours are still celebrated.</small></span>
      <Toggle label="Celebrate other players’ wins" checked={effects.othersWins} onChange={(othersWins) => studio.setting('effects', { ...effects, othersWins })} />
    </div>
  </div>;
}

function EffectCard({ preset, studio, focused, equipped, onTry, onEquip }: { preset: AnimationPreset; studio: Studio; focused: boolean; equipped: boolean; onTry: () => void; onEquip: () => void }) {
  const { watching, ready, setReady, bind } = useWatch(studio.motionAllowed);
  const favorite = studio.library.settings.favorites.includes(preset.id);
  const live = studio.playing && studio.nowPlaying?.presetId === preset.id;
  const name = presetName(preset);
  return <article className={`fx-card ${equipped ? 'equipped' : ''} ${focused ? 'focused' : ''} ${live ? 'live' : ''}`} {...bind}>
    <button type="button" className="fx-pick" aria-pressed={focused} aria-label={`Try ${name} on the table`} aria-describedby={`fx-${preset.id}`} onClick={onTry} onDoubleClick={onEquip}>
      <span className="fx-media">
        <img src={posterUrl(preset.id)} alt="" loading="lazy" decoding="async" draggable={false} />
        {watching && <video ref={startMuted} className={ready ? 'ready' : ''} src={clipUrl(preset.id)} autoPlay muted loop playsInline preload="auto" aria-hidden="true" onPlaying={() => setReady(true)} />}
        {equipped && <span className="fx-badge"><Icon name="check" size={12} />Equipped</span>}
        {live && <span className="fx-live" aria-hidden="true"><i /><i /><i /></span>}
      </span>
      <span className="fx-info"><b>{name}</b><small id={`fx-${preset.id}`}>{MOOD_LABEL[moodOf(preset)]} · {seconds(preset.duration)}</small></span>
    </button>
    <button type="button" className={`fx-heart ${favorite ? 'on' : ''}`} aria-pressed={favorite} aria-label={favorite ? `Remove ${name} from favorites` : `Add ${name} to favorites`} onClick={() => studio.toggleFavorite(preset.id)}>
      <Icon name={favorite ? 'heart-fill' : 'heart'} size={15} /></button>
  </article>;
}

function EffectDetail({ preset, studio, equipped, onTry, onEquip }: { preset: AnimationPreset; studio: Studio; equipped: boolean; onTry: () => void; onEquip: () => void }) {
  const { street } = studio;
  const favorite = studio.library.settings.favorites.includes(preset.id);
  const name = presetName(preset);
  return <div className="fx-detail" aria-label={`${name} details`}>
    <div className="fx-detail-main">
      <img className="fx-detail-art" src={posterUrl(preset.id)} alt="" draggable={false} />
      <div>
        <span className="eyebrow">{MOOD_LABEL[moodOf(preset)]} · {seconds(preset.duration)}</span>
        <h3>{name}</h3>
        <p>{preset.description}</p>
      </div>
    </div>
    <div className="fx-detail-actions">
      <button type="button" className="secondary-button" onClick={onTry}><Icon name="play" size={14} />Try on table</button>
      {equipped ? <span className="equipped-note"><Icon name="check" size={15} />Equipped for the {streetLower(street)}</span>
        : <button type="button" className="primary-button" onClick={onEquip}>Equip for the {streetLower(street)}</button>}
      <button type="button" className={`icon-toggle ${favorite ? 'on' : ''}`} aria-pressed={favorite} aria-label={favorite ? `Remove ${name} from favorites` : `Add ${name} to favorites`} onClick={() => studio.toggleFavorite(preset.id)}>
        <Icon name={favorite ? 'heart-fill' : 'heart'} size={17} /></button>
    </div>
    {equipped && preset.parameters.length > 0 && <FineTune preset={preset} street={street} studio={studio} />}
  </div>;
}
