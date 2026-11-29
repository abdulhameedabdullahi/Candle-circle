// @vitest-environment jsdom
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { App, type AppEnv } from '../App';
import { listCircles, loadLedger } from '../storage';
import { useFreshDatabase } from '../test/storageHelpers';

function makeEnv(): AppEnv {
  let n = 0;
  return {
    newId: () => `id-${++n}`,
    now: () => '2025-01-01T00:00:00.000Z',
    randoms: (count) => Array.from({ length: count }, () => 0),
  };
}

type User = ReturnType<typeof userEvent.setup>;

/** Creates a circle through the UI (₦5000 each) and lands on the circle screen. */
async function openNewCircle(user: User, members: string[]) {
  await user.click(await screen.findByRole('button', { name: 'Start a circle' }));
  await user.type(screen.getByLabelText('Circle name'), 'Ada Ajo');
  await user.type(screen.getByLabelText('Amount each person pays per round (₦)'), '5000');
  await user.type(screen.getByLabelText('Members (one name per line)'), members.join('{Enter}'));
  await user.click(screen.getByRole('button', { name: 'Light the circle' }));
  await screen.findByText('Saved on this phone.');
}

async function pay(user: User, name: string, amount?: string) {
  await user.click(screen.getByRole('button', { name: `Record payment for ${name}` }));
  if (amount !== undefined) {
    const input = screen.getByLabelText('Amount paid (₦)');
    await user.clear(input);
    await user.type(input, amount);
  }
  await user.click(screen.getByRole('button', { name: 'Light the candle' }));
}

async function storedLedger() {
  const listed = await listCircles();
  if (!listed.ok) throw new Error('list failed');
  const id = listed.value.circles[0]!.id;
  const ledger = await loadLedger(id);
  if (!ledger.ok) throw new Error('ledger failed');
  return ledger.value;
}

function table(container: HTMLElement) {
  const svg = container.querySelector('svg.seance-table');
  if (!svg) throw new Error('no table');
  return svg;
}

describe('Batch 3: circle screen, candles, record payment, payout', () => {
  useFreshDatabase();

  describe('table (3.1 to 3.4)', () => {
    it('has one candle per member, a state class each, and a halo on the recipient only', async () => {
      const user = userEvent.setup();
      const { container } = render(<App env={makeEnv()} />);
      await openNewCircle(user, ['Ada', 'Bola', 'Chi']);

      let svg = table(container);
      expect(svg.querySelectorAll('.candle')).toHaveLength(3);
      expect(svg.querySelectorAll('.candle--unpaid')).toHaveLength(3);
      expect(svg.querySelectorAll('.table-halo')).toHaveLength(1);

      await pay(user, 'Ada');
      await pay(user, 'Bola', '2000');
      svg = table(container);
      const candles = Array.from(svg.querySelectorAll('.candle'));
      expect(candles[0]!.classList.contains('candle--paid')).toBe(true);
      expect(candles[1]!.classList.contains('candle--part')).toBe(true);
      expect(candles[2]!.classList.contains('candle--unpaid')).toBe(true);
      expect(svg.querySelectorAll('.table-halo')).toHaveLength(1);
    });

    it('SVG is aria-hidden and the pot is shown in it', async () => {
      const user = userEvent.setup();
      const { container } = render(<App env={makeEnv()} />);
      await openNewCircle(user, ['Ada', 'Bola']);
      const svg = table(container);
      expect(svg.getAttribute('aria-hidden')).toBe('true');
      expect(svg.querySelector('.table-pot')?.textContent).toBe('₦0');
    });
  });

  describe('circle screen (5.1 to 5.4)', () => {
    it('shows heading, pot line, statuses, record buttons and the note', async () => {
      const user = userEvent.setup();
      render(<App env={makeEnv()} />);
      await openNewCircle(user, ['Ada', 'Bola']);
      expect(
        screen.getByRole('heading', { name: 'Round 1 of 2: Ada collects' }),
      ).toBeInTheDocument();
      expect(screen.getByText('₦0 of ₦10,000 in the pot')).toBeInTheDocument();
      const rows = screen.getAllByRole('listitem');
      expect(within(rows[0]!).getByText('Not paid yet')).toBeInTheDocument();
      expect(within(rows[0]!).getByText('Collects this round')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Record payment for Ada' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Record payment for Bola' })).toBeInTheDocument();
      expect(
        screen.getByText('Candle Circle only records. Hand the money over yourselves.'),
      ).toBeInTheDocument();
    });
  });

  describe('record payment (6.1 to 6.5)', () => {
    it('prefills the amount owed and shows both buttons', async () => {
      const user = userEvent.setup();
      render(<App env={makeEnv()} />);
      await openNewCircle(user, ['Ada', 'Bola']);
      await user.click(screen.getByRole('button', { name: 'Record payment for Bola' }));
      expect(screen.getByLabelText('Amount paid (₦)')).toHaveValue('5000');
      expect(screen.getByRole('button', { name: 'Light the candle' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Not now' })).toBeInTheDocument();
    });

    it('full payment: lights the candle, saves, and removes the record button', async () => {
      const user = userEvent.setup();
      render(<App env={makeEnv()} />);
      await openNewCircle(user, ['Ada', 'Bola']);
      await pay(user, 'Bola');
      const status = screen.getByRole('status');
      expect(within(status).getByText("Bola's candle is lit.")).toBeInTheDocument();
      expect(within(status).getByText('Saved on this phone.')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Record payment for Bola' })).not.toBeInTheDocument();
      expect(screen.queryByLabelText('Amount paid (₦)')).not.toBeInTheDocument();
      const ledger = await storedLedger();
      expect(ledger.contributions.map((c) => c.amountKobo)).toEqual([500000]);
    });

    it('part payment: shows what is left, saves, and prefills the rest next time', async () => {
      const user = userEvent.setup();
      render(<App env={makeEnv()} />);
      await openNewCircle(user, ['Ada', 'Bola']);
      await pay(user, 'Bola', '2000');
      const status = screen.getByRole('status');
      expect(within(status).getByText('Bola has paid part. ₦3,000 to go.')).toBeInTheDocument();
      expect(within(status).getByText('Saved on this phone.')).toBeInTheDocument();
      expect(screen.getByText('₦2,000 of ₦10,000 in the pot')).toBeInTheDocument();
      expect(screen.getByText('Part paid')).toBeInTheDocument();
      expect((await storedLedger()).contributions.map((c) => c.amountKobo)).toEqual([200000]);

      await user.click(screen.getByRole('button', { name: 'Record payment for Bola' }));
      expect(screen.getByLabelText('Amount paid (₦)')).toHaveValue('3000');
    });

    it('overpayment: shows the error, keeps the form open and saves nothing', async () => {
      const user = userEvent.setup();
      render(<App env={makeEnv()} />);
      await openNewCircle(user, ['Ada', 'Bola']);
      await pay(user, 'Bola', '6000');
      expect(
        screen.getAllByText(
          'That is more than Bola owes this round. The most you can add is ₦5,000.',
        ).length,
      ).toBeGreaterThan(0);
      expect(screen.getByLabelText('Amount paid (₦)')).toBeInTheDocument();
      expect(screen.getByText('₦0 of ₦10,000 in the pot')).toBeInTheDocument();
      expect((await storedLedger()).contributions).toHaveLength(0);
    });

    it('bad amount text shows the amount error', async () => {
      const user = userEvent.setup();
      render(<App env={makeEnv()} />);
      await openNewCircle(user, ['Ada', 'Bola']);
      await pay(user, 'Bola', 'abc');
      expect(
        screen.getAllByText('That amount looks spooky. Use digits only, like 5000.').length,
      ).toBeGreaterThan(0);
    });

    it('moves focus into the form on open, and back to the opening button on "Not now"', async () => {
      const user = userEvent.setup();
      render(<App env={makeEnv()} />);
      await openNewCircle(user, ['Ada', 'Bola']);
      await user.click(screen.getByRole('button', { name: 'Record payment for Bola' }));
      expect(screen.getByLabelText('Amount paid (₦)')).toHaveFocus();
      await user.click(screen.getByRole('button', { name: 'Not now' }));
      expect(screen.queryByLabelText('Amount paid (₦)')).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Record payment for Bola' })).toHaveFocus();
    });

    it('returns focus to the opening button after a part payment', async () => {
      const user = userEvent.setup();
      render(<App env={makeEnv()} />);
      await openNewCircle(user, ['Ada', 'Bola']);
      await pay(user, 'Bola', '2000');
      expect(screen.getByRole('button', { name: 'Record payment for Bola' })).toHaveFocus();
    });

    it('returns focus to the member list heading when the button is gone (full payment)', async () => {
      const user = userEvent.setup();
      render(<App env={makeEnv()} />);
      await openNewCircle(user, ['Ada', 'Bola']);
      await pay(user, 'Bola');
      expect(screen.getByRole('heading', { name: 'Members' })).toHaveFocus();
    });
  });

  describe('payout (7.1 to 7.3)', () => {
    it('waits with "candles" (plural), then "candle" (singular), then shows the button', async () => {
      const user = userEvent.setup();
      render(<App env={makeEnv()} />);
      await openNewCircle(user, ['Ada', 'Bola', 'Chi']);
      expect(screen.getByText('Waiting for 3 more candles.')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /Hand over the pot/ })).not.toBeInTheDocument();
      await pay(user, 'Ada');
      await pay(user, 'Bola');
      expect(screen.getByText('Waiting for 1 more candle.')).toBeInTheDocument();
      await pay(user, 'Chi', '4000');
      expect(screen.getByText('Waiting for 1 more candle.')).toBeInTheDocument();
      await pay(user, 'Chi', '1000');
      expect(screen.queryByText(/Waiting for/)).not.toBeInTheDocument();
      expect(
        screen.getByRole('button', { name: 'Hand over the pot to Ada' }),
      ).toBeInTheDocument();
    });

    it('hands over the pot, says who is next, moves to round 2 and saves', async () => {
      const user = userEvent.setup();
      render(<App env={makeEnv()} />);
      await openNewCircle(user, ['Ada', 'Bola']);
      await pay(user, 'Ada');
      await pay(user, 'Bola');
      await user.click(screen.getByRole('button', { name: 'Hand over the pot to Ada' }));
      const status = screen.getByRole('status');
      expect(within(status).getByText('Pot handed over to Ada. Next up: Bola.')).toBeInTheDocument();
      expect(within(status).getByText('Saved on this phone.')).toBeInTheDocument();
      expect(
        screen.getByRole('heading', { name: 'Round 2 of 2: Bola collects' }),
      ).toBeInTheDocument();
      expect((await storedLedger()).payouts).toHaveLength(1);
    });

    it('after the last round shows the complete text and no record or payout buttons', async () => {
      const user = userEvent.setup();
      render(<App env={makeEnv()} />);
      await openNewCircle(user, ['Ada', 'Bola']);
      await pay(user, 'Ada');
      await pay(user, 'Bola');
      await user.click(screen.getByRole('button', { name: 'Hand over the pot to Ada' }));
      await pay(user, 'Ada');
      await pay(user, 'Bola');
      await user.click(screen.getByRole('button', { name: 'Hand over the pot to Bola' }));
      const status = screen.getByRole('status');
      expect(
        within(status).getByText('The circle is complete. Every candle has had its turn.'),
      ).toBeInTheDocument();
      expect(within(status).getByText('Saved on this phone.')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /Record payment/ })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /Hand over the pot/ })).not.toBeInTheDocument();
      expect((await storedLedger()).payouts).toHaveLength(2);
    });
  });
});
