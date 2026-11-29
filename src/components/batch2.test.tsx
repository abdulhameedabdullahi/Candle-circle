// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App, type AppEnv } from '../App';
import { useFreshDatabase } from '../test/storageHelpers';

const FOOTER = 'Candle Circle keeps the record. It does not hold or move money.';

function makeEnv(randoms: number[] = [0, 0, 0, 0, 0]): AppEnv {
  let n = 0;
  return {
    newId: () => `id-${++n}`,
    now: () => '2025-01-01T00:00:00.000Z',
    randoms: (count) => randoms.slice(0, count),
  };
}

type User = ReturnType<typeof userEvent.setup>;

async function fillForm(
  user: User,
  fields: { name?: string; amount?: string; members?: string },
) {
  await user.click(await screen.findByRole('button', { name: 'Start a circle' }));
  if (fields.name) await user.type(screen.getByLabelText('Circle name'), fields.name);
  if (fields.amount) {
    await user.type(screen.getByLabelText('Amount each person pays per round (₦)'), fields.amount);
  }
  if (fields.members) {
    await user.type(screen.getByLabelText('Members (one name per line)'), fields.members);
  }
}

describe('Batch 2: list, create and saving', () => {
  useFreshDatabase();
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('shows the empty list, the start button and the footer', async () => {
    render(<App env={makeEnv()} />);
    expect(await screen.findByText('No circles yet. Light your first candle.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Start a circle' })).toBeInTheDocument();
    expect(screen.getByText(FOOTER)).toBeInTheDocument();
  });

  it('opens the create form with its labels and buttons, and keeps the footer', async () => {
    const user = userEvent.setup();
    render(<App env={makeEnv()} />);
    await user.click(await screen.findByRole('button', { name: 'Start a circle' }));
    expect(screen.getByLabelText('Circle name')).toBeInTheDocument();
    expect(screen.getByLabelText('Amount each person pays per round (₦)')).toBeInTheDocument();
    expect(screen.getByLabelText('Members (one name per line)')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Draw the order' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Light the circle' })).toBeInTheDocument();
    expect(screen.getByText(FOOTER)).toBeInTheDocument();
  });

  it('creates a circle and shows "Saved on this phone."', async () => {
    const user = userEvent.setup();
    render(<App env={makeEnv()} />);
    await fillForm(user, { name: 'Ada Ajo', amount: '5000', members: 'Ada{Enter}Bola{Enter}Chi' });
    await user.click(screen.getByRole('button', { name: 'Light the circle' }));
    expect(await screen.findByRole('heading', { name: 'Ada Ajo' })).toBeInTheDocument();
    expect(await screen.findByText('Saved on this phone.')).toBeInTheDocument();
    expect(screen.getByText(FOOTER)).toBeInTheDocument();
  });

  it('shows a saved circle in the list with "Round 1 of 3" and "Open"', async () => {
    const user = userEvent.setup();
    render(<App env={makeEnv()} />);
    await fillForm(user, { name: 'Ada Ajo', amount: '5000', members: 'Ada{Enter}Bola{Enter}Chi' });
    await user.click(screen.getByRole('button', { name: 'Light the circle' }));
    await screen.findByText('Saved on this phone.');
    await user.click(screen.getByRole('button', { name: 'Back to circles' }));
    expect(await screen.findByText('Ada Ajo')).toBeInTheDocument();
    expect(screen.getByText('Round 1 of 3')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Open' })).toBeInTheDocument();
    expect(screen.queryByText('No circles yet. Light your first candle.')).not.toBeInTheDocument();
  });

  it('"Draw the order" uses the fixed randoms', async () => {
    const user = userEvent.setup();
    render(<App env={makeEnv([0, 0, 0])} />);
    await fillForm(user, { members: 'Ada{Enter}Bola{Enter}Chi' });
    await user.click(screen.getByRole('button', { name: 'Draw the order' }));
    const box = screen.getByLabelText('Members (one name per line)') as HTMLTextAreaElement;
    expect(box.value).toBe('Bola\nChi\nAda');
  });

  describe('create errors (4.4)', () => {
    it('INVALID_NAME', async () => {
      const user = userEvent.setup();
      render(<App env={makeEnv()} />);
      await fillForm(user, { amount: '5000', members: 'Ada{Enter}Bola' });
      await user.click(screen.getByRole('button', { name: 'Light the circle' }));
      expect((await screen.findAllByText('Please type a name.')).length).toBeGreaterThan(0);
    });

    it('INVALID_AMOUNT', async () => {
      const user = userEvent.setup();
      render(<App env={makeEnv()} />);
      await fillForm(user, { name: 'Ajo', amount: 'abc', members: 'Ada{Enter}Bola' });
      await user.click(screen.getByRole('button', { name: 'Light the circle' }));
      expect(
        (await screen.findAllByText('That amount looks spooky. Use digits only, like 5000.')).length,
      ).toBeGreaterThan(0);
    });

    it('TOO_FEW_MEMBERS', async () => {
      const user = userEvent.setup();
      render(<App env={makeEnv()} />);
      await fillForm(user, { name: 'Ajo', amount: '5000', members: 'Ada' });
      await user.click(screen.getByRole('button', { name: 'Light the circle' }));
      expect((await screen.findAllByText('A circle needs at least 2 people.')).length).toBeGreaterThan(0);
    });

    it('TOO_MANY_MEMBERS', async () => {
      const user = userEvent.setup();
      render(<App env={makeEnv()} />);
      const names = Array.from({ length: 31 }, (_, i) => `Person${i + 1}`).join('{Enter}');
      await fillForm(user, { name: 'Ajo', amount: '5000', members: names });
      await user.click(screen.getByRole('button', { name: 'Light the circle' }));
      expect(
        (await screen.findAllByText('That is a big circle! Keep it to 30 people or fewer.')).length,
      ).toBeGreaterThan(0);
    });

    it('DUPLICATE_MEMBER', async () => {
      const user = userEvent.setup();
      render(<App env={makeEnv()} />);
      await fillForm(user, { name: 'Ajo', amount: '5000', members: 'Ada{Enter}ada' });
      await user.click(screen.getByRole('button', { name: 'Light the circle' }));
      expect(
        (
          await screen.findAllByText(
            'Two people share the same name. Add a letter to tell them apart.',
          )
        ).length,
      ).toBeGreaterThan(0);
    });

    it('any other error (draw with too few randoms)', async () => {
      const user = userEvent.setup();
      render(<App env={makeEnv([])} />);
      await fillForm(user, { members: 'Ada{Enter}Bola{Enter}Chi' });
      await user.click(screen.getByRole('button', { name: 'Draw the order' }));
      expect(
        (await screen.findAllByText('Something went wrong. Nothing was lost. Tap Try again.')).length,
      ).toBeGreaterThan(0);
    });
  });

  it('shows the save failure text, then "Try again" saves', async () => {
    const user = userEvent.setup();
    vi.stubGlobal('indexedDB', {
      open: () => {
        throw new Error('open failed');
      },
    });
    render(<App env={makeEnv()} />);
    await fillForm(user, { name: 'Ada Ajo', amount: '5000', members: 'Ada{Enter}Bola' });
    await user.click(screen.getByRole('button', { name: 'Light the circle' }));
    expect(
      await screen.findByText('Could not save. Your last change is still on screen. Tap Try again.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Ada Ajo' })).toBeInTheDocument();

    vi.unstubAllGlobals();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Saved on this phone.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument();
  });

  it('shows the unavailable text and the session still works', async () => {
    const user = userEvent.setup();
    vi.stubGlobal('indexedDB', undefined);
    render(<App env={makeEnv()} />);
    const text =
      'Saving is switched off in this browser. Your changes will be lost when you close it.';
    expect(await screen.findByText(text)).toBeInTheDocument();
    await fillForm(user, { name: 'Ada Ajo', amount: '5000', members: 'Ada{Enter}Bola' });
    await user.click(screen.getByRole('button', { name: 'Light the circle' }));
    expect(await screen.findByRole('heading', { name: 'Ada Ajo' })).toBeInTheDocument();
    expect(await screen.findByText(text)).toBeInTheDocument();
    expect(screen.queryByText('Saved on this phone.')).not.toBeInTheDocument();
  });
});
