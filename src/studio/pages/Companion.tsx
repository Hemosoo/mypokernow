import { useRef, useState, type CSSProperties } from 'react';
import { CAT_COATS, CAT_EYES, COATS, COLLARS } from '../../puppy/coats';
import { HOME, familyOf, familyOfMotif } from '../../themes/family';
import { builtInTheme } from '../../themes/defaults';
import type { CatCoat, CatEyes, CompanionAction, CompanionKind, CompanionSettings, PuppyCoat, PuppyCollar } from '../../types';
import type { Studio } from '../studio-types';
import { Section, Segmented, Setting, Toggle } from '../ui';

const COAT_NAMES: Record<PuppyCoat, string> = { golden: 'Golden', chocolate: 'Chocolate', cream: 'Cream', midnight: 'Midnight', silver: 'Silver' };
const COLLAR_NAMES: Record<PuppyCollar, string> = { ruby: 'Ruby', sapphire: 'Sapphire', emerald: 'Emerald', violet: 'Violet' };
const TRICKS: { action: CompanionAction; label: string; cat?: string }[] = [
  { action: 'celebrate', label: 'Celebrate' }, { action: 'nap', label: 'Nap' }, { action: 'bark', label: 'Bark', cat: 'Meow' },
  { action: 'tilt', label: 'Head tilt' }, { action: 'scratch', label: 'Scratch', cat: 'Groom' }, { action: 'stretch', label: 'Stretch' },
];
/** The puppy's page in Puppy, the cat's in Cat Café: each lives in one theme, and only their own is ever at the table. */
export function CompanionPage({ studio }: { studio: Studio }) {
  const { theme } = studio;
  const kind: CompanionKind = familyOf(theme) === 'cat' ? 'cat' : 'puppy', who = kind;
  const companion = theme.companion;
  // Sent away and called back, they look as they did.
  const last = useRef<CompanionSettings>(companion ?? builtInTheme(HOME[kind])!.companion!);
  if (companion) last.current = companion;
  const [refused, setRefused] = useState('');
  const set = (patch: Partial<CompanionSettings>) => studio.patchCompanion({ ...last.current, ...patch, kind });
  const blocked = !studio.motionAllowed ? `Reduced motion is on, so the ${who} rests quietly. Turn it off in Settings to see tricks.`
    : companion && !companion.animations ? 'Turn on “Joins the action” to see tricks.' : '';
  const act = (action: CompanionAction) => {
    const done = studio.companionAct(action);
    setRefused(done ? '' : `The ${who} is busy or still settling in. Try again in a moment.`);
  };

  return <div className="page companion-page">
    <header className="page-head"><h2>{kind === 'cat' ? 'Cat' : 'Puppy'}</h2><p>A small 3D character who lives on this table. Never covers cards, chips, names or buttons.</p></header>

    <Setting title="Stays at the table" description={familyOfMotif(theme.table.motif) === kind ? `Off, the ${who} comes over only to deal and turn the cards, then leaves.` : `Off, the ${who} leaves this theme and its cards are dealt the usual way.`}>
      <Toggle label={`${kind === 'cat' ? 'Cat' : 'Puppy'} stays at the table`} checked={Boolean(companion)} onChange={(on) => (on ? set({}) : studio.patchCompanion(undefined))} /></Setting>

    {companion && <>
      <Section title="Look" note={`Click the ${who} on the table to say hello.`}>
        {kind === 'cat' ? <>
        <div className="field"><span className="label" id="cat-coat-label">Coat</span>
          <div className="swatch-row" role="radiogroup" aria-labelledby="cat-coat-label">
            {(Object.keys(CAT_COATS) as CatCoat[]).filter((coat) => coat !== 'bluegrey').map((coat) => {
              const on = (companion.catCoat ?? 'tabby') === coat, colors = CAT_COATS[coat];
              return <button type="button" role="radio" key={coat} aria-checked={on} className={`swatch ${on ? 'on' : ''}`} onClick={() => set({ catCoat: coat })}
                style={{ '--a': colors.fur, '--b': colors.cream, '--c': colors.stripe ?? colors.patchA ?? colors.fur } as CSSProperties}><i aria-hidden="true" />{colors.name}</button>;
            })}
          </div></div>
        <div className="field"><span className="label" id="eyes-label">Eyes</span>
          <div className="swatch-row" role="radiogroup" aria-labelledby="eyes-label">
            {(Object.keys(CAT_EYES) as CatEyes[]).map((eyes) => {
              const on = (companion.eyes ?? 'green') === eyes;
              return <button type="button" role="radio" key={eyes} aria-checked={on} className={`swatch round ${on ? 'on' : ''}`} onClick={() => set({ eyes })}
                style={{ '--a': CAT_EYES[eyes].iris } as CSSProperties}><i aria-hidden="true" />{CAT_EYES[eyes].name}</button>;
            })}
          </div></div>
        </> : <div className="field"><span className="label" id="coat-label">Coat</span>
          <div className="swatch-row" role="radiogroup" aria-labelledby="coat-label">
            {(Object.keys(COATS) as PuppyCoat[]).map((coat) => {
              const on = (companion.coat ?? 'golden') === coat;
              return <button type="button" role="radio" key={coat} aria-checked={on} className={`swatch ${on ? 'on' : ''}`} onClick={() => set({ coat })}
                style={{ '--a': COATS[coat].fur, '--b': COATS[coat].cream, '--c': COATS[coat].ear } as CSSProperties}><i aria-hidden="true" />{COAT_NAMES[coat]}</button>;
            })}
          </div></div>}
        <div className="field"><span className="label" id="collar-label">{kind === 'cat' ? 'Collar and bell' : 'Collar'}</span>
          <div className="swatch-row" role="radiogroup" aria-labelledby="collar-label">
            {(Object.keys(COLLARS) as PuppyCollar[]).map((collar) => {
              const on = (companion.collar ?? 'ruby') === collar;
              return <button type="button" role="radio" key={collar} aria-checked={on} className={`swatch round ${on ? 'on' : ''}`} onClick={() => set({ collar })}
                style={{ '--a': COLLARS[collar] } as CSSProperties}><i aria-hidden="true" />{COLLAR_NAMES[collar]}</button>;
            })}
          </div></div>
        <div className="field"><span className="label">Size</span><Segmented label={`${who === 'cat' ? 'Cat' : 'Puppy'} size`} value={companion.scale} options={[['small', 'Small'], ['medium', 'Medium'], ['large', 'Large']]} onChange={(scale) => set({ scale })} /></div>
      </Section>

      <Section title="Personality">
        <div className="field"><span className="label">Energy</span><Segmented label={`${who === 'cat' ? 'Cat' : 'Puppy'} energy`} value={companion.intensity} options={[['subtle', 'Calm'], ['normal', 'Lively'], ['playful', 'Playful']]} onChange={(intensity) => set({ intensity })} /></div>
        <p className="hint">{companion.intensity === 'subtle' ? 'Moves less, rests more, small celebrations.' : companion.intensity === 'playful' ? 'Bigger hops, more tricks between hands, pushes fresh bets now and then.' : 'Wags, looks around, and celebrates every pot.'}</p>
        <Setting title="Joins the action" description={kind === 'cat' ? 'Watches the bets, bats folded cards away and curls up on the winner’s chips. Off, it watches from its spot.' : 'Noses bets into the pot, bats folded cards away and celebrates wins. Off, it watches from its spot.'}>
          <Toggle label={`${who === 'cat' ? 'Cat' : 'Puppy'} joins the action`} checked={companion.animations} onChange={(animations) => set({ animations })} /></Setting>
      </Section>

      <Section title="Try a trick" note={blocked || 'Plays on the table, right now.'}>
        <div className="trick-grid">
          {TRICKS.map((trick) => <button type="button" key={trick.action} className="trick" disabled={Boolean(blocked)} onClick={() => act(trick.action)}>{kind === 'cat' ? trick.cat ?? trick.label : trick.label}</button>)}
        </div>
        {refused && !blocked && <p className="hint" role="status">{refused}</p>}
      </Section>
    </>}
  </div>;
}
