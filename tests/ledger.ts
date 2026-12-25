import type { TableAction } from '../src/stage/actions';
import type { Truth } from './poker';

/** What a person would write down: one line for everything that happened. */
export const amount = (value: number): string => String(Math.round(value * 100) / 100);
export function told(actions: TableAction[]): string[] {
  return actions.flatMap((action): string[] => {
    switch (action.type) {
      case 'check': return [`check ${action.position}`];
      case 'fold': return [`fold ${action.position}`];
      case 'bet': return [`bet ${action.position} ${amount(action.added)}`];
      case 'refund': return [`refund ${action.position} ${amount(action.amount)}`];
      case 'award': return [`award ${[...action.winners].sort((a, b) => a - b).join('+')} ${amount(action.pot)} ${action.contested ? 'shown' : 'alone'}`];
      case 'new-hand': return ['clear'];
      case 'deal': return [`deal ${[...action.positions].sort((a, b) => a - b).join(',')}`];
      case 'ante': return [`ante ${action.bets.map((bet) => `${bet.position}:${amount(bet.amount)}`).sort().join(',')}`];
      default: return [];
    }
  });
}
export function truly(truth: Truth[]): string[] {
  const lines: string[] = [], antes = new Map<number, number>(); let first = -1;
  for (const event of truth) switch (event.type) {
    case 'check': lines.push(`check ${event.seat}`); break; case 'fold': lines.push(`fold ${event.seat}`); break;
    case 'bet': lines.push(`bet ${event.seat} ${amount(event.added)}`); break; case 'refund': lines.push(`refund ${event.seat} ${amount(event.amount)}`); break;
    case 'award': lines.push(`award ${[...event.seats].sort((a, b) => a - b).join('+')} ${amount(event.amount)} ${event.contested ? 'shown' : 'alone'}`); break;
    case 'clear': lines.push('clear'); break; case 'deal': lines.push(`deal ${[...event.seats].sort((a, b) => a - b).join(',')}`); break;
    case 'ante': if (first < 0) first = lines.length; antes.set(event.seat, (antes.get(event.seat) ?? 0) + event.amount); break; default: break;
  }
  if (antes.size) lines.splice(first, 0, `ante ${[...antes].map(([seat, value]) => `${seat}:${amount(value)}`).sort().join(',')}`);
  return lines;
}
/** Blinds go down together: their order says nothing. */
export const posts = (lines: string[]): string[] => { const end = lines.findIndex((line) => line.startsWith('deal')), cut = end < 0 ? lines.length : end; return [...lines.slice(0, cut).sort(), ...lines.slice(cut)]; };
