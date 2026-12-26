import { useEffect, useState } from 'react';
import { DEFAULTS, type Preferences } from '../../salon/preferences';
import { roomPreferences } from '../../storage/room';
import type { Studio } from '../studio-types';
import { Icon, Range, Section, Segmented, Setting, Toggle } from '../ui';

const percent = (value: number): string => `${Math.round(value * 100)}%`;
const CONTROLS: [string, string][] = [
  ['Hold your cards', 'Look at them'], ['Click your cards', 'Pick up or put down'], ['Drag', 'Look around'], ['Wheel', 'Lean in'], ['Double-click', 'Look back at the table'],
];

/**
 * The Salon is a place rather than a look, so it has its own page: the same settings as its menu at the
 * table, kept in the same place. A change made in either shows in the other, and in the preview, at once.
 */
export function RoomPage({ studio }: { studio: Studio }) {
  // Nothing to change until the settings there are have been read: a change made to the defaults instead would be saved over them.
  const [prefs, setPrefs] = useState<Preferences>();
  useEffect(() => {
    let here = true; void roomPreferences.read().then((value) => { if (here) setPrefs(value); });
    const stop = roomPreferences.subscribe((value) => { if (here) setPrefs(value); }); return () => { here = false; stop(); };
  }, []);
  const head = <header className="page-head"><h2>Room</h2><p>{studio.theme.name} is a real 3D room with its own cards, chips and dealer. This is what you can change about it, here or from the menu at the table.</p></header>;
  if (!prefs) return <div className="page room-page" aria-busy="true">{head}</div>;
  const set = (change: Partial<Preferences>): void => { const next = { ...prefs, ...change }; setPrefs(next); roomPreferences.write(next); };
  const changed = (Object.keys(DEFAULTS) as (keyof Preferences)[]).some((key) => prefs[key] !== DEFAULTS[key]);
  return <div className="page room-page">
    {head}

    <Section title="Sound">
      <Setting title="Sound"><Toggle label="Sound" checked={!prefs.muted} onChange={(on) => set({ muted: !on })} /></Setting>
      {!prefs.muted && <>
        <Range label="Table sounds" value={prefs.sound} min={0} max={1} step={0.01} format={percent} onChange={(sound) => set({ sound })} />
        <Range label="Fire and rain" value={prefs.ambience} min={0} max={1} step={0.01} format={percent} onChange={(ambience) => set({ ambience })} />
      </>}
    </Section>

    <Section title="Your cards">
      <Setting title="Keep my cards up" description="Holds them up from the moment they arrive, instead of face down in front of you."><Toggle label="Keep my cards up" checked={prefs.show} onChange={(show) => set({ show })} /></Setting>
      <Setting title="“Hold to see your cards” hint" description="The small reminder beside your cards."><Toggle label="Hold to see your cards hint" checked={prefs.hint} onChange={(hint) => set({ hint })} /></Setting>
    </Section>

    <Section title="Picture">
      <div className="field"><span className="label">Graphics</span>
        <Segmented label="Graphics quality" value={prefs.quality} options={[['auto', 'Auto'], ['low', 'Low'], ['medium', 'Medium'], ['high', 'High'], ['ultra', 'Ultra']]} onChange={(quality) => set({ quality })} /></div>
      <p className="hint">Auto suits most computers. If the table feels slow, choose Low. The room reopens when this changes.</p>
      <Setting title="Natural head movement" description="A slight sway, as if you were sitting there."><Toggle label="Natural head movement" checked={prefs.sway} onChange={(sway) => set({ sway })} /></Setting>
    </Section>

    <Section title="At the table">
      <dl className="room-controls">{CONTROLS.map(([what, does]) => <div key={what}><dt>{what}</dt><dd>{does}</dd></div>)}</dl>
    </Section>

    {changed && <button type="button" className="text-button" onClick={() => set(DEFAULTS)}><Icon name="reset" size={14} />Reset the room’s settings</button>}
  </div>;
}
