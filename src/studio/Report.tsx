import { useEffect, useMemo, useRef, useState } from 'react';
import type { RuntimeStatus } from '../storage/diagnostics';
import { gather, least } from '../support/facts';
import { describe, REPO, reportLink, written, type Facts, type ReportKind } from '../support/report';
import type { Studio } from './studio-types';
import { Icon, Segmented, Toggle } from './ui';

const KINDS: [ReportKind, string][] = [['problem', 'Something is broken'], ['idea', 'I have an idea']];
/** What was typed survives closing the window by accident; sending it clears it. */
let draft = '';

/** The usual causes, said before a report is written about them. */
function firstTry(studio: Studio, tables: RuntimeStatus[]): string {
  if (!studio.extensionContext) return 'This is a preview of the studio. To use themes on PokerNow, open the studio from the extension’s toolbar icon.';
  if (!studio.library.settings.enabled) return 'Customization is switched off, so PokerNow shows its normal table. The switch is at the top right of the studio.';
  if (!tables.length) return 'No PokerNow table answered. If you have one open, refresh that tab: it needs one refresh after the extension is installed or updated.';
  const stuck = tables.find((table) => table.state === 'error' || table.state === 'unsupported');
  return stuck ? `PokerNow tab: ${stuck.reason}` : '';
}

export function ReportDialog({ studio, kind: opening, onClose }: { studio: Studio; kind: ReportKind; onClose: () => void }) {
  const [kind, setKind] = useState(opening);
  const [text, setText] = useState(draft);
  const [facts, setFacts] = useState<Facts | null>(null);
  const [include, setInclude] = useState(true);
  const [opened, setOpened] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');
  const area = useRef<HTMLTextAreaElement>(null);
  const back = useRef(document.activeElement);
  // Read once, as things were when the window opened.
  const library = useRef(studio.library);
  useEffect(() => {
    let here = true; area.current?.focus();
    void gather(library.current).catch(least).then((found) => { if (here) setFacts(found); });
    const from = back.current;
    return () => { here = false; (from as HTMLElement | null)?.focus?.(); };
  }, []);
  useEffect(() => {
    const key = (event: KeyboardEvent): void => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [onClose]);
  const type = (value: string): void => { draft = value; setText(value); setError(''); };

  const all = useMemo(() => (facts ? describe(facts) : ''), [facts]);
  const details = kind === 'problem' && include ? all : '';
  const ready = Boolean(text.trim());
  const link = useMemo(() => reportLink(kind, text, details), [kind, text, details]);
  const hint = kind === 'problem' && facts ? firstTry(studio, facts.tables) : '';

  const copy = async (): Promise<boolean> => {
    try { await navigator.clipboard.writeText(written(kind, text, details)); setCopied(true); window.setTimeout(() => setCopied(false), 2500); return true; }
    catch { setError('Copying was blocked by the browser. Select your text above and copy it by hand.'); return false; }
  };

  return <div className="modal-backdrop" onPointerDown={(event) => { if (event.target === event.currentTarget && !text.trim()) onClose(); }}>
    <div className="dialog report-dialog" role="dialog" aria-modal="true" aria-labelledby="report-title">
      <header className="dialog-head"><h2 id="report-title">{kind === 'idea' ? 'Suggest an idea' : 'Report a problem'}</h2>
        <button type="button" className="icon-button" onClick={onClose} aria-label="Close"><Icon name="close" size={17} /></button></header>

      {opened ? <section className="import-part stacked" role="status">
        <h3><Icon name="external" size={16} />One more step, on GitHub</h3>
        <p>Your report is filled in on the page that just opened. Sign in if it asks, then press the button there to send it. Nothing is sent until you do.</p>
        {!link.complete && <p>It was too long to fit, so the end is cut there. The whole report is copied: paste it over the text.</p>}
        <p>You can paste a screenshot there too. Reports are public, so crop out player names.</p>
        <div className="button-row">
          <button type="button" className="primary-button" onClick={() => { draft = ''; onClose(); }}>Done</button>
          <button type="button" className="secondary-button" onClick={() => setOpened(false)}>Back to my report</button>
        </div>
      </section> : <>
        <section className="import-part stacked">
          <Segmented label="What is it about" value={kind} options={KINDS} onChange={setKind} />
          {hint && <p className="report-hint"><Icon name="bolt" size={15} /><span><b>Try this first.</b> {hint}</span></p>}
          <label htmlFor="report-text">{kind === 'idea' ? 'What would you like?' : 'What happened?'}</label>
          <textarea id="report-text" ref={area} value={text} onChange={(event) => type(event.target.value)} rows={5}
            placeholder={kind === 'idea' ? 'For example: a winter theme with snow on the rail.' : 'What you were doing, what you saw, and what you expected instead.'} />
        </section>
        {kind === 'problem' && <section className="import-part stacked">
          <div className="report-include"><div><h3>Include technical details</h3><p>Your theme and settings, browser, graphics, and recent errors. No player names, cards or game links.</p></div>
            <Toggle label="Include technical details" checked={include} onChange={setInclude} /></div>
          {include && <details><summary>See exactly what is included</summary><pre className="prompt">{all || 'Collecting…'}</pre></details>}
        </section>}
        <section className="import-part stacked">
          {error && <p className="import-error" role="alert">{error}</p>}
          <div className="button-row">
            {ready ? <a className="primary-button" href={link.url} target="_blank" rel="noreferrer" onClick={() => { if (!link.complete) void copy(); setOpened(true); }}><Icon name="external" size={15} />Continue on GitHub</a>
              : <button type="button" className="primary-button" disabled><Icon name="external" size={15} />Continue on GitHub</button>}
            <button type="button" className="secondary-button" disabled={!ready} onClick={() => { void copy(); }}><Icon name={copied ? 'check' : 'copy'} size={15} />{copied ? 'Copied' : 'Copy the report'}</button>
          </div>
          <p>GitHub reports are public and need a free account. Without one, copy the report and send it to whoever shared this extension with you. <a href={`${REPO}/issues`} target="_blank" rel="noreferrer">See what others reported</a></p>
        </section>
      </>}
    </div>
  </div>;
}
