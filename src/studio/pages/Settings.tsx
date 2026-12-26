import { useState } from 'react';
import type { EffectSettings, WinSize } from '../../types';
import { UNOFFICIAL, VERSION } from '../../version';
import { SHORTCUTS } from '../CommandMenu';
import type { Studio } from '../studio-types';
import { Icon, Kbd, Range, Section, Segmented, Setting, Toggle } from '../ui';

type Switch = Exclude<keyof EffectSettings, 'winSize' | 'othersWins'>;
const EFFECTS: [Switch, string, string][] = [
  ['chips', 'Moving chips', 'Bets and the pot as chip stacks that slide between seats.'],
  ['celebrations', 'Winner celebrations', 'Light, a spotlight, the room’s flourish and your hand named on your wins. Size is set under Wins.'],
  ['moments', 'Table moments', 'Turn light, all-in beat, fold muck and the low-time cue.'],
  ['ambience', 'Ambient particles', 'Dust, petals or pixels drifting above the felt.'],
];
type Mode = 'high' | 'balanced' | 'light';
const MODES: Record<Mode, { name: string; note: string; effects: Record<Switch, boolean> }> = {
  high: { name: 'High quality', note: 'Everything on.', effects: { chips: true, celebrations: true, moments: true, ambience: true } },
  balanced: { name: 'Balanced', note: 'No ambient particles.', effects: { chips: true, celebrations: true, moments: true, ambience: false } },
  light: { name: 'Lightweight', note: 'Card effects only. Best on older laptops.', effects: { chips: false, celebrations: false, moments: false, ambience: false } },
};
const modeOf = (effects: EffectSettings): Mode | undefined => (Object.keys(MODES) as Mode[]).find((mode) => (Object.keys(MODES[mode].effects) as Switch[]).every((key) => MODES[mode].effects[key] === effects[key]));
const WIN_SIZES: [WinSize, string][] = [['quiet', 'Quiet'], ['balanced', 'Balanced'], ['loud', 'Loud']];
const WIN_NOTES: Record<WinSize, string> = {
  quiet: 'At most a sweep of light across the felt. Your hand is still named when you win.',
  balanced: 'Grows with the pot: a glow, then a sweep of light, then a spotlight and the room’s own flourish for a big pot.',
  loud: 'Every win one step bigger than its pot. Big pots get the full show.',
};

export function SettingsPage({ studio }: { studio: Studio }) {
  const { library, inspection } = studio;
  const settings = library.settings;
  const mode = modeOf(settings.effects);
  const [confirm, setConfirm] = useState(false);
  // The Salon keeps its own time, sound and picture: what it would not use is not here while it is in use.
  const flat = !studio.theme.scene;
  return <div className="page settings-page">
    <header className="page-head"><h2>Settings</h2><p>{flat ? 'For the whole extension. Your theme’s look and effects have pages of their own.' : <>For the whole extension. Sound, graphics and how your cards are held are on {studio.theme.name}’s <button type="button" className="link-button" onClick={() => studio.goTo('room')}>Room page</button>.</>}</p></header>

    <Section title="PokerNow">
      <Setting title="Customization" description={settings.enabled ? `On: “${studio.theme.name}” shows on every PokerNow table you open.` : 'Off: PokerNow shows its normal table. Your themes are kept.'}>
        <Toggle label="Enable customization in settings" checked={settings.enabled} onChange={(value) => studio.setting('enabled', value)} /></Setting>
      <div className="connection">
        {!studio.extensionContext && <p className="hint">This is a browser preview: changes are saved on this website only. Open the studio from the extension’s toolbar icon to apply them to PokerNow.</p>}
        <button type="button" className="secondary-button" onClick={studio.checkConnection} disabled={studio.checkingConnection}><Icon name="external" size={15} />{studio.checkingConnection ? 'Checking…' : 'Check PokerNow connection'}</button>
        {inspection && <div className="connection-results" role="status">
          {inspection.context === 'standalone' ? <p>Browser preview only. Open the extension studio from the Chrome toolbar to connect to PokerNow.</p>
            : !inspection.statuses.length ? <p>No PokerNow tab answered. Open a table, refresh the tab after installing or reloading the extension, then check again.</p>
              : inspection.statuses.map((status, index) => <div className={`connection-result state-${status.state}`} key={status.tabId ?? index}>
                <strong>{status.state === 'ready' ? 'Connected' : status.state[0]!.toUpperCase() + status.state.slice(1)}</strong>
                <p>{status.reason}</p>
                <small>{status.tableCount} table · {status.seatCount} seats · {status.boardCount} boards · {status.cardCount} card elements</small>
              </div>)}
        </div>}
      </div>
    </Section>

    <Section title="Motion and accessibility">
      <Setting title="Reduced motion" description={flat ? `Cards land in place without flying, shaking or flashing${studio.theme.companion ? `, and the ${studio.theme.companion.kind} rests quietly` : ''}. Also follows your system setting.` : 'The view and the firelight keep still; hands and cards still move. Also follows your system setting.'}>
        <Toggle label="Reduced motion" checked={settings.reducedMotion} onChange={(value) => studio.setting('reducedMotion', value)} /></Setting>
      {flat && <Range label="Animation speed on PokerNow" value={settings.speed} min={0.5} max={2} step={0.1} format={(value) => `${Number(value.toFixed(1))}×`} onChange={(value) => studio.setting('speed', value)}
        hint="1× is the designed pace. The studio’s preview speed (¼×, ½×) is separate and never saved." />}
    </Section>

    {flat && <><Section title="Performance" note="How much the table does besides the card effects.">
      <div className="mode-grid" role="radiogroup" aria-label="Performance mode">
        {(Object.keys(MODES) as Mode[]).map((key) => <button type="button" role="radio" key={key} aria-checked={mode === key} className={`mode ${mode === key ? 'on' : ''}`}
          onClick={() => studio.setting('effects', { ...settings.effects, ...MODES[key].effects })}><b>{MODES[key].name}</b><small>{MODES[key].note}</small></button>)}
      </div>
      {!mode && <p className="hint">Custom: your own mix below.</p>}
      {EFFECTS.map(([key, title, description]) => <Setting key={key} title={title} description={description}>
        <Toggle label={`Enable ${key}`} checked={settings.effects[key]} onChange={(value) => studio.setting('effects', { ...settings.effects, [key]: value })} /></Setting>)}
    </Section>

    <Section title="Wins" note="How big a win gets. The Win tab in Effects plays each step on the preview table.">
      <div className="field"><span className="label">Size</span>
        <Segmented label="Win size" value={settings.effects.winSize} options={WIN_SIZES} onChange={(winSize) => studio.setting('effects', { ...settings.effects, winSize })} /></div>
      <p className="hint">{WIN_NOTES[settings.effects.winSize]}</p>
      <Setting title="Celebrate other players’ wins" description="Off, other players’ wins keep to their chips sliding over; yours are still celebrated.">
        <Toggle label="Celebrate other players’ wins" checked={settings.effects.othersWins} onChange={(othersWins) => studio.setting('effects', { ...settings.effects, othersWins })} /></Setting>
    </Section></>}

    <Section title="Your data" note="Themes, settings and images stay on this computer, in this browser profile.">
      <div className="button-row">
        {!studio.theme.scene && <button type="button" className="secondary-button" onClick={() => studio.exportTheme(studio.theme.id)}><Icon name="download" size={15} />Export “{studio.theme.name}”</button>}
        <button type="button" className="secondary-button" onClick={studio.openImport}><Icon name="upload" size={15} />Import a theme</button>
      </div>
      <Setting title="Reset settings and built-in themes" description="Your own themes are kept. You can undo this.">
        {confirm ? <span className="inline-confirm"><button type="button" className="danger-button" onClick={() => { setConfirm(false); studio.resetEverything(); }}>Reset</button>
          <button type="button" className="ghost-button" onClick={() => setConfirm(false)}>Cancel</button></span>
          : <button type="button" className="secondary-button" onClick={() => setConfirm(true)}>Reset…</button>}
      </Setting>
    </Section>

    <Section title="Help" note="Reports open on GitHub, filled in and ready to send. Nothing is sent until you press the button there.">
      <div className="button-row">
        <button type="button" className="secondary-button" onClick={() => studio.openReport('problem')}><Icon name="flag" size={15} />Report a problem</button>
        <button type="button" className="secondary-button" onClick={() => studio.openReport('idea')}><Icon name="spark" size={15} />Suggest an idea</button>
      </div>
      <p className="hint">Version {VERSION}</p>
    </Section>

    <Section title="Keyboard shortcuts">
      <dl className="shortcut-list">{SHORTCUTS.map(([keys, action]) => <div key={keys}><dt>{keys.split(' or ').map((key, index) => <span key={key}>{index > 0 && ' or '}<Kbd>{key}</Kbd></span>)}</dt><dd>{action}</dd></div>)}</dl>
    </Section>

    <p className="fine-print"><Icon name="check" size={15} />The extension only changes how the table looks. It never changes the game, looks for hidden cards, delays your turn or presses PokerNow’s buttons. {UNOFFICIAL}</p>
  </div>;
}
