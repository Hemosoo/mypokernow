import { Component, type ReactNode } from 'react';
import { gather } from '../support/facts';
import { explainError, noteProblem } from '../support/problems';
import { describe, reportLink } from '../support/report';
import { Icon } from './ui';

/** If the studio itself breaks, say so and offer the way out, rather than leave an empty page. */
export class Crash extends Component<{ children: ReactNode }, { what: string; details: string }> {
  override state = { what: '', details: '' };
  static getDerivedStateFromError(error: unknown): { what: string } { return { what: explainError(error) || 'Unknown error' }; }
  override componentDidCatch(error: unknown): void {
    noteProblem('The studio stopped', error);
    void gather().then((facts) => this.setState({ details: describe(facts) })).catch(() => {});
  }
  override render(): ReactNode {
    const { what, details } = this.state; if (!what) return this.props.children;
    return <div className="welcome" role="alert"><div className="welcome-card crash">
      <h1>The studio ran into a problem</h1>
      <p>Your themes are saved, and PokerNow is not affected. Reloading usually fixes this.</p>
      <div className="button-row">
        <button type="button" className="primary-button" onClick={() => location.reload()}><Icon name="replay" size={15} />Reload the studio</button>
        <a className="secondary-button" target="_blank" rel="noreferrer" href={reportLink('problem', `The studio stopped working.\n\n${what}\n\nWhat I was doing: `, details).url}><Icon name="external" size={15} />Report it on GitHub</a>
      </div>
      <pre className="prompt">{what}</pre>
    </div></div>;
  }
}
