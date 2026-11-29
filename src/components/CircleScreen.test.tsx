// @vitest-environment jsdom
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import {
  createCircle,
  newLedger,
  recordContribution,
  recordPayout,
  type Circle,
  type Ledger,
} from '../domain/circle';
import { CircleScreen } from './CircleScreen';

function makeCircle(): Circle {
  const r = createCircle({
    id: 'c1',
    name: 'Ada Ajo',
    contributionKobo: 500000,
    memberNames: ['Ada', 'Bola', 'Chi'],
    memberIds: ['m1', 'm2', 'm3'],
  });
  if (!r.ok) throw new Error('bad fixture');
  return r.value;
}

function pay(circle: Circle, ledger: Ledger, id: string, round: number, member: string, kobo: number) {
  const r = recordContribution(circle, ledger, {
    id,
    roundIndex: round,
    memberId: member,
    amountKobo: kobo,
    paidAt: '2025-01-01T00:00:00.000Z',
  });
  if (!r.ok) throw new Error('bad fixture');
  return r.value;
}

describe('CircleScreen', () => {
  it('shows heading, pot line, statuses, record buttons and the note', async () => {
    const circle = makeCircle();
    let ledger = pay(circle, newLedger('c1'), 'p1', 0, 'm1', 500000);
    ledger = pay(circle, ledger, 'p2', 0, 'm2', 100000);
    render(<CircleScreen circle={circle} ledger={ledger} />);

    expect(
      screen.getByRole('heading', { name: 'Round 1 of 3: Ada collects' }),
    ).toBeInTheDocument();
    expect(screen.getByText('₦6,000 of ₦15,000 in the pot')).toBeInTheDocument();

    const rows = screen.getAllByRole('listitem');
    expect(within(rows[0]!).getByText('Paid')).toBeInTheDocument();
    expect(within(rows[0]!).getByText('Collects this round')).toBeInTheDocument();
    expect(within(rows[1]!).getByText('Part paid')).toBeInTheDocument();
    expect(within(rows[2]!).getByText('Not paid yet')).toBeInTheDocument();

    expect(screen.queryByRole('button', { name: 'Record payment for Ada' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Record payment for Bola' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Record payment for Chi' })).toBeInTheDocument();
    expect(
      screen.getByText('Candle Circle only records. Hand the money over yourselves.'),
    ).toBeInTheDocument();
  });

  it('opens a placeholder for the chosen member', async () => {
    const user = userEvent.setup();
    render(<CircleScreen circle={makeCircle()} ledger={newLedger('c1')} />);
    await user.click(screen.getByRole('button', { name: 'Record payment for Chi' }));
    expect(screen.getByText(/The payment form for Chi/)).toBeInTheDocument();
  });

  it('shows the complete text and no record buttons after every round is paid out', () => {
    const circle = makeCircle();
    let ledger = newLedger('c1');
    for (let round = 0; round < 3; round++) {
      for (const m of ['m1', 'm2', 'm3']) {
        ledger = pay(circle, ledger, `c-${round}-${m}`, round, m, 500000);
      }
      const p = recordPayout(circle, ledger, {
        id: `o-${round}`,
        roundIndex: round,
        paidAt: '2025-01-01T00:00:00.000Z',
      });
      if (!p.ok) throw new Error('bad fixture');
      ledger = p.value;
    }
    render(<CircleScreen circle={circle} ledger={ledger} />);
    expect(
      screen.getByText('The circle is complete. Every candle has had its turn.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Record payment/ })).not.toBeInTheDocument();
  });
});
