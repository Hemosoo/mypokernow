import { useEffect, useMemo, useRef, useState } from 'react';
import { aiPrompt } from '../themes/ai';
import { builtInTheme, isBuiltIn } from '../themes/defaults';
import type { StudioMode, Theme } from '../types';
import type { Studio } from './studio-types';
import { playable, ThemeThumb, useHoverPlay } from './ThemeThumb';
import { Icon, Kbd } from './ui';
import { UNOFFICIAL } from '../version';

/**
 * The studio has two ways in. "Just pick a theme" is a single page of ready-made
 * tables, one click each, plus importing one a friend or an AI made. "Customize
 * everything" is the full workspace. The choice is asked once and can be changed
 * any time from either side.
 */

const Brand = () => <span className="brand-mark" aria-hidden="true"><svg viewBox="0 0 24 24" width="18" height="18"><path d="M12 3c1.4 2.5 7 6.2 7 10a4 4 0 0 1-6.3 3.3c.3 1.6 1 2.8 2.3 3.7H9c1.3-.9 2-2.1 2.3-3.7A4 4 0 0 1 5 13c0-3.8 5.6-7.5 7-10Z" fill="currentColor" /></svg></span>;

export function Welcome({ studio, onChoose }: { studio: Studio; onChoose: (mode: StudioMode) => void }) {
  const fan = useMemo(() => ['room-anime', 'room-salon', 'room-puppy'].map((id) => studio.library.themes.find((theme) => theme.id === id)).filter((theme): theme is Theme => Boolean(theme)), [studio.library.themes]);
  const first = useRef<HTMLButtonElement>(null);
  useEffect(() => { first.current?.focus(); }, []);
  return <div className="welcome" role="dialog" aria-modal="true" aria-labelledby="welcome-title">
    <div className="welcome-card">
      <span className="welcome-brand"><Brand />PokerNow Customizer</span>
      <h1 id="welcome-title">How would you like to start?</h1>
      <div className="welcome-choices">
        <button ref={first} type="button" className="welcome-choice" onClick={() => onChoose('simple')}>
          <span className="welcome-art fan">{fan.map((theme) => <ThemeThumb key={theme.id} theme={theme} playing={false} motion={false} />)}</span>
          <b>Just pick a theme</b>
          <small>Ready-made tables, one click each. Import one a friend or an AI made.</small>
        </button>
        <button type="button" className="welcome-choice" onClick={() => onChoose('studio')}>
          <span className="welcome-art studio-art" aria-hidden="true"><Icon name="brush" size={30} /><Icon name="cards" size={30} /><Icon name="spark" size={30} /></span>
          <b>Customize everything</b>
          <small>The full studio: cards, felt, effects, wins and the companion, on a live preview table.</small>
        </button>
      </div>
      <p className="welcome-note">You can switch at any time. Everything stays on this computer: no account, no tracking.</p>
      <p className="welcome-note">{UNOFFICIAL}</p>
    </div>
  </div>;
}

export function SimpleHome({ studio }: { studio: Studio }) {
  const { library, theme, extensionContext } = studio;
  const enabled = library.settings.enabled;
  const state = !enabled ? 'Off' : extensionContext ? 'Live' : 'Preview only';
  const builtIn = library.themes.filter((item) => isBuiltIn(item.id));
  const own = library.themes.filter((item) => !isBuiltIn(item.id));
  return <div className="simple">
    <header className="simple-bar">
      <span className="welcome-brand"><Brand />PokerNow Customizer</span>
      <div className="simple-tools">
        <button type="button" className="ghost-button" onClick={() => studio.openReport('problem')} aria-label="Report a problem"><Icon name="flag" size={15} /><span className="wide-only">Report a problem</span></button>
        <button type="button" className="ghost-button" onClick={() => studio.setting('mode', 'studio')}><Icon name="brush" size={15} />Customize</button>
        <button type="button" className={`power ${enabled && extensionContext ? 'live' : ''} ${enabled ? 'on' : 'off'}`} role="switch" aria-checked={enabled} aria-label="Enable customization on PokerNow"
          onClick={() => studio.setting('enabled', !enabled)}>
          <span className="power-text"><b>PokerNow</b><small><i aria-hidden="true" />{state}</small></span>
          <span className={`switch ${enabled ? 'is-on' : ''}`} aria-hidden="true"><span /></span>
        </button>
      </div>
    </header>
    <main className="simple-main">
      <section className="simple-hero">
        <h1>Pick your table</h1>
        <p>{extensionContext ? 'One click and it’s on every PokerNow table you open.' : 'One click to choose. Open this from the extension’s toolbar icon to use it on PokerNow.'} Change it whenever you like.</p>
        {extensionContext && <p className="simple-tip">A game you already had open needs one refresh. <Kbd>Alt</Kbd> <Kbd>Shift</Kbd> <Kbd>P</Kbd> goes between your theme and PokerNow’s own table.</p>}
      </section>
      <div className="simple-grid">
        {[...builtIn, ...own].map((item) => <SimpleCard key={item.id} item={item} studio={studio} active={item.id === theme.id} own={!isBuiltIn(item.id)} />)}
        <button type="button" className="simple-import" onClick={studio.openImport}>
          <Icon name="upload" size={24} /><b>Import a theme</b><small>One a friend exported, or one an AI assistant wrote for you.</small>
        </button>
      </div>
      <p className="fine-print"><Icon name="check" size={15} />Only the look of the table changes. The game, the cards and what PokerNow’s buttons do never change. {UNOFFICIAL}</p>
    </main>
  </div>;
}

function SimpleCard({ item, studio, active, own }: { item: Theme; studio: Studio; active: boolean; own: boolean }) {
  // Built-ins describe themselves from the code, so a saved copy never shows an old description.
  const note = (isBuiltIn(item.id) ? builtInTheme(item.id)?.description : item.description) || (own ? 'Your theme' : '');
  const plays = studio.motionAllowed && playable(item);
  // Hover (or focus) plays the theme for real, like a video thumbnail; the Watch button does the same on a touch screen.
  const { playing, bind, toggle, stop } = useHoverPlay(plays);
  return <article className={`simple-card ${active ? 'active' : ''} ${playing ? 'watching' : ''}`} {...bind}>
    <button type="button" className="simple-pick" onClick={() => studio.applyTheme(item.id)} aria-pressed={active} aria-label={active ? `${item.name}, in use` : `Use ${item.name}`}>
      <ThemeThumb theme={item} playing={playing} motion={studio.motionAllowed} />
      {active && <span className="theme-flag"><Icon name="check" size={12} />In use</span>}
    </button>
    {plays && <button type="button" className={`simple-watch ${playing ? 'on' : ''}`} aria-pressed={playing} aria-label={playing ? `Stop the ${item.name} preview` : `Watch ${item.name} play`}
      onClick={() => (playing ? stop() : toggle())}><Icon name={playing ? 'pause' : 'play'} size={13} />{playing ? 'Playing' : 'Watch'}</button>}
    <div className="simple-info">
      <b>{item.name}{own && <span className="tag">Yours</span>}</b>
      <small>{note}</small>
    </div>
  </article>;
}

export function ImportDialog({ onClose, onFile, onText }: { onClose: () => void; onFile: () => void; onText: (text: string) => Promise<string | undefined> }) {
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const prompt = useMemo(aiPrompt, []);
  const area = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const key = (event: KeyboardEvent): void => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [onClose]);
  const submit = async (): Promise<void> => {
    setBusy(true); setError('');
    const problem = await onText(text);
    setBusy(false);
    if (problem) setError(problem);
  };
  const copy = async (): Promise<void> => {
    try { await navigator.clipboard.writeText(prompt); setCopied(true); window.setTimeout(() => setCopied(false), 2500); }
    catch { setCopied(false); setError('Copying was blocked. Open “See the prompt” and copy it from there.'); }
  };
  return <div className="modal-backdrop" onPointerDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <div className="dialog import-dialog" role="dialog" aria-modal="true" aria-labelledby="import-title">
      <header className="dialog-head"><h2 id="import-title">Import a theme</h2>
        <button type="button" className="icon-button" onClick={onClose} aria-label="Close"><Icon name="close" size={17} /></button></header>

      <section className="import-part">
        <div><h3>From a file</h3><p>A theme someone exported from this extension.</p></div>
        <button type="button" className="secondary-button" onClick={onFile}><Icon name="upload" size={15} />Choose a file…</button>
      </section>

      <section className="import-part stacked">
        <h3><label htmlFor="theme-code">Paste a theme</label></h3>
        <p>Paste an AI assistant’s whole answer, or theme code from anywhere. Anything around the theme is ignored.</p>
        <textarea id="theme-code" ref={area} value={text} onChange={(event) => { setText(event.target.value); setError(''); }} spellCheck={false}
          placeholder={'{\n  "name": "Deep Sea",\n  "card": { … },\n  "table": { … }\n}'} rows={7} />
        {error && <p className="import-error" role="alert">{error}</p>}
        <button type="button" className="primary-button" disabled={!text.trim() || busy} onClick={() => { void submit(); }}>{busy ? 'Importing…' : 'Import and use'}</button>
      </section>

      <section className="import-part stacked ai">
        <h3><Icon name="spark" size={16} />Make one with AI</h3>
        <ol>
          <li>Copy the prompt and paste it into ChatGPT, Claude, Gemini or any assistant.</li>
          <li>Add what you’d like, for example “a deep-sea table with glowing jellyfish colours”.</li>
          <li>Paste its answer into the box above.</li>
        </ol>
        <div className="button-row">
          <button type="button" className="secondary-button" onClick={() => { void copy(); }}><Icon name={copied ? 'check' : 'copy'} size={15} />{copied ? 'Copied' : 'Copy the prompt'}</button>
        </div>
        <details><summary>See the prompt</summary><pre className="prompt">{prompt}</pre></details>
      </section>
    </div>
  </div>;
}
