import { roundSummary, type Circle, type Ledger } from '../domain/circle';
import { formatKobo } from '../domain/money';

const MAX_NAMES = 10;

function nameList(names: string[], empty: string): string {
  if (names.length === 0) return empty;
  const shown = names.slice(0, MAX_NAMES).join(', ');
  const more = names.length - MAX_NAMES;
  return more > 0 ? `${shown} and ${more} more` : shown;
}

function safeRoundNumber(circle: Circle, current: number): number {
  const total = Math.max(1, circle.members.length);
  if (!Number.isFinite(current)) return 1;
  return Math.min(total, Math.max(1, Math.trunc(current) + 1));
}

/**
 * Plain-text status of one round, for sharing. Pure. `current` is the round index.
 * If the round cannot be summarised, only the first line is returned.
 */
export function buildCircleSummary(circle: Circle, ledger: Ledger, current: number): string {
  const total = circle.members.length;
  const summary = roundSummary(circle, ledger, current);
  if (!summary.ok) {
    return `${circle.name}, round ${safeRoundNumber(circle, current)} of ${total}`;
  }
  const s = summary.value;
  const nameOf = new Map(circle.members.map((m) => [m.id, m.name]));
  const namesWhere = (keep: (status: string) => boolean): string[] =>
    s.members
      .filter((m) => keep(m.status))
      .map((m) => nameOf.get(m.memberId))
      .filter((n): n is string => typeof n === 'string');

  return [
    `${circle.name}, round ${current + 1} of ${total}`,
    `${s.recipient.name} collects this round.`,
    `In the pot: ${formatKobo(s.collectedKobo)} of ${formatKobo(s.expectedKobo)}`,
    `Paid: ${nameList(namesWhere((st) => st === 'paid'), 'nobody yet')}`,
    `Not paid yet: ${nameList(
      namesWhere((st) => st !== 'paid'),
      'nobody, everyone has paid',
    )}`,
  ].join('\n');
}
