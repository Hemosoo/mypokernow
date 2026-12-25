import type { Preferences } from '../salon/preferences';
import type { RuntimeStatus } from '../storage/diagnostics';
import { BUILT_IN_TIMESTAMP, builtInTheme } from '../themes/defaults';
import type { Library, Theme } from '../types';
import { tidy, type Problem } from './problems';

/**
 * A report is written here and sent by its author: the studio opens GitHub's own form with the boxes filled in,
 * and nothing leaves the computer until they press its button. The two forms are in .github/ISSUE_TEMPLATE;
 * their file names and field ids (`what`, `details`) are used below.
 */
export const REPO = 'https://github.com/Hemosoo/mypokernow';
export type ReportKind = 'problem' | 'idea';

export interface Facts {
  version: string;
  extension: boolean;
  library?: Library;
  /** Open PokerNow tabs that answered. */
  tables: RuntimeStatus[];
  /** The Salon's own settings, when that theme is in use. */
  room?: Preferences;
  /** Browser, screen and graphics, one line each. */
  computer: string[];
  systemReducedMotion: boolean;
  problems: Problem[];
}

const onOff = (value: boolean): string => (value ? 'on' : 'off');
const RECENT = 'Recent problems, newest first:';

/** A theme someone made is described, never named: names are theirs. */
function themeLine(theme: Theme): string {
  const shipped = builtInTheme(theme.id);
  if (shipped) return shipped.name + (theme.updatedAt === BUILT_IN_TIMESTAMP ? '' : ' (changed)');
  return `their own${theme.scene === 'salon' ? ', a copy of The Salon' : theme.companion ? `, with a ${theme.companion.kind}` : ''}`;
}

export function describe({ version, extension, library, tables, room, computer, systemReducedMotion, problems }: Facts): string {
  const lines = [`Version ${version}${extension ? '' : ' (browser preview, not the extension)'}`];
  if (library) {
    const { settings, themes } = library, theme = themes.find((item) => item.id === settings.activeThemeId), { effects } = settings;
    lines.push(`Theme: ${theme ? themeLine(theme) : 'none'}`);
    lines.push(`Customization ${onOff(settings.enabled)}, reduced motion ${onOff(settings.reducedMotion)}${systemReducedMotion ? ' (on for the whole computer)' : ''}, speed ${settings.speed}x`);
    lines.push(`Effects: chips ${onOff(effects.chips)}, celebrations ${onOff(effects.celebrations)}, moments ${onOff(effects.moments)}, ambience ${onOff(effects.ambience)}; wins ${effects.winSize}, others' wins ${onOff(effects.othersWins)}`);
    if (theme?.scene === 'salon' && room) lines.push(`The Salon: graphics ${room.quality}, sound ${room.muted ? 'muted' : 'on'}, sway ${onOff(room.sway)}`);
  }
  if (extension) lines.push(...(tables.length ? tables.map((table) => `PokerNow tab: ${table.state}${table.version === version ? '' : `, still on version ${table.version}`}; tables ${table.tableCount}, seats ${table.seatCount}, boards ${table.boardCount}, cards ${table.cardCount}. ${tidy(table.reason)}`) : ['PokerNow tab: none answered']));
  lines.push(...computer);
  if (problems.length) lines.push(RECENT, ...[...problems].reverse().map(({ at, where, what, times }) => `- ${new Date(at).toISOString().slice(0, 16).replace('T', ' ')} UTC, ${where} ${what}${times > 1 ? ` (${times} times)` : ''}`));
  return lines.join('\n');
}

/** The first line, short enough for a list of reports. */
export function titleOf(text: string): string {
  const line = text.trim().split('\n')[0]!.trim(); if (line.length <= 80) return line;
  const cut = line.slice(0, 78), space = cut.lastIndexOf(' '); return `${cut.slice(0, space > 40 ? space : 78)}…`;
}

/** The whole report as text, for sending any other way. */
export const written = (kind: ReportKind, text: string, details: string): string =>
  [`PokerNow Customizer: ${kind === 'idea' ? 'an idea' : 'a problem'}`, text.trim(), details && `Technical details\n${details}`].filter(Boolean).join('\n\n');

/**
 * Someone who is signed out is sent to sign in first, and GitHub carries the address along encoded a second time.
 * Past about 8,000 characters it drops the address, and the report with it, so that is the length that counts.
 */
const ROOM = 7400;
/** Half of a two-part character, such as an emoji cut in two, cannot be put in an address. */
const whole = (text: string): string => text.replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, '');

/** GitHub's form with this report in it. `complete` is false when the words had to be cut to fit. */
export function reportLink(kind: ReportKind, text: string, details: string): { url: string; complete: boolean } {
  const words = whole(text.trim());
  const link = (what: string, more: string): string => {
    const fields = { template: `${kind}.yml`, title: whole(titleOf(words)), what, ...(more ? { details: whole(more) } : {}) };
    return `${REPO}/issues/new?${Object.entries(fields).map(([key, value]) => `${key}=${encodeURIComponent(value)}`).join('&')}`;
  };
  const fits = (url: string): boolean => encodeURIComponent(url).length <= ROOM;
  // The oldest problems go first, then the end of a very long description.
  const lines = details.split('\n'), recent = lines.indexOf(RECENT), least = recent < 0 ? lines.length : recent;
  let url = link(words, lines.join('\n'));
  while (!fits(url) && lines.length > least) { lines.pop(); url = link(words, lines.join('\n')); }
  if (fits(url)) return { url, complete: true };
  const letters = Array.from(words), cut = (length: number): string => link(`${letters.slice(0, length).join('')}… (cut short here; the whole report was copied, so it can be pasted over this)`, lines.join('\n'));
  let low = 0, high = letters.length;
  while (low < high) { const middle = Math.ceil((low + high) / 2); if (fits(cut(middle))) low = middle; else high = middle - 1; }
  return { url: cut(low), complete: false };
}
