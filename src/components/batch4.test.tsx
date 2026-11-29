// @vitest-environment jsdom
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { App, type AppEnv } from '../App';
import { COPIED_TEXT, MANUAL_SHARE_TEXT, deliverShare, type ShareEnv } from '../domain-ui/share';
import { FOOTER_TEXT } from './Footer';
import { useFreshDatabase } from '../test/storageHelpers';
import { PROPERTY_OPTIONS } from '../test/arbitraries';
import fc from 'fast-check';

type User = ReturnType<typeof userEvent.setup>;

function makeEnv(extra: Partial<AppEnv> = {}): AppEnv {
  let n = 0;
  return {
    newId: () => `id-${++n}`,
    now: () => '2025-01-01T00:00:00.000Z',
    randoms: (count) => Array.from({ length: count }, () => 0),
    download: vi.fn(),
    ...extra,
  };
}

function shareEnv(extra: Partial<ShareEnv> = {}): ShareEnv {
  return { online: false, openUrl: vi.fn(), ...extra };
}

async function openNewCircle(user: User, name = 'Ada Ajo') {
  await user.click(await screen.findByRole('button', { name: 'Start a circle' }));
  await user.type(screen.getByLabelText('Circle name'), name);
  await user.type(screen.getByLabelText('Amount each person pays per round (₦)'), '5000');
  await user.type(screen.getByLabelText('Members (one name per line)'), 'Ada{Enter}Bola');
  await user.click(screen.getByRole('button', { name: 'Light the circle' }));
  await screen.findByText('Saved on this phone.');
}

/** A File whose text() always works (jsdom may not provide it) or is made to fail. */
function backupFile(text: string | Error): File {
  const file = new File([typeof text === 'string' ? text : ''], 'backup.json', {
    type: 'application/json',
  });
  Object.defineProperty(file, 'text', {
    value: () => (typeof text === 'string' ? Promise.resolve(text) : Promise.reject(text)),
  });
  return file;
}

async function restore(user: User, text: string | Error) {
  const input = await screen.findByLabelText('Restore a backup');
  await user.upload(input, backupFile(text));
}

describe('Batch 4: backup, share and footer', () => {
  useFreshDatabase();

  describe('footer (4.2)', () => {
    it('shows on the list, create and circle screens', async () => {
      const user = userEvent.setup();
      render(<App env={makeEnv()} />);
      expect(await screen.findByText(FOOTER_TEXT)).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Start a circle' }));
      expect(screen.getByRole('heading', { name: 'Start a circle' })).toBeInTheDocument();
      expect(screen.getAllByText(FOOTER_TEXT)).toHaveLength(1);
      await user.type(screen.getByLabelText('Circle name'), 'Ada Ajo');
      await user.type(screen.getByLabelText('Amount each person pays per round (₦)'), '5000');
      await user.type(screen.getByLabelText('Members (one name per line)'), 'Ada{Enter}Bola');
      await user.click(screen.getByRole('button', { name: 'Light the circle' }));
      await screen.findByText('Saved on this phone.');
      expect(screen.getAllByText(FOOTER_TEXT)).toHaveLength(1);
    });
  });

  describe('backup download (9.1)', () => {
    it('hands the download a file name from the circle name and JSON text', async () => {
      const user = userEvent.setup();
      const download = vi.fn();
      render(<App env={makeEnv({ download })} />);
      await openNewCircle(user, "Ada's Ajo");
      await user.click(screen.getByRole('button', { name: 'Save a backup' }));
      expect(download).toHaveBeenCalledTimes(1);
      const [fileName, text] = download.mock.calls[0] as [string, string];
      expect(fileName).toBe('candle-circle-ada-s-ajo-backup.json');
      expect(JSON.parse(text).format).toBe('candle-circle-backup');
    });
  });

  describe('restore (9.2)', () => {
    it.each([
      ['not a backup', '{"hello":1}', 'That file does not look like a Candle Circle backup.'],
      [
        'a newer version',
        JSON.stringify({ format: 'candle-circle-backup', backupVersion: 2 }),
        'That backup is from a newer version of the app.',
      ],
      ['too big', 'x'.repeat(1_000_001), 'That file is too big to be a backup.'],
    ])('shows the right text for %s', async (_label, text, expected) => {
      const user = userEvent.setup();
      render(<App env={makeEnv()} />);
      await restore(user, text);
      expect(await screen.findByText(expected)).toBeInTheDocument();
    });

    it('shows the generic text when the file cannot be read', async () => {
      const user = userEvent.setup();
      render(<App env={makeEnv()} />);
      await restore(user, new Error('boom'));
      expect(
        await screen.findByText('Something went wrong. Nothing was lost. Tap Try again.'),
      ).toBeInTheDocument();
    });

    it('restores a saved backup and says so', async () => {
      const user = userEvent.setup();
      const download = vi.fn();
      render(<App env={makeEnv({ download })} />);
      await openNewCircle(user);
      await user.click(screen.getByRole('button', { name: 'Save a backup' }));
      const text = (download.mock.calls[0] as [string, string])[1];
      await user.click(screen.getByRole('button', { name: 'Back to circles' }));
      await restore(user, text);
      // The name is taken, so storage adds " (restored)" and the app reports that name.
      expect(await screen.findByText('Restored as Ada Ajo (restored).')).toBeInTheDocument();
      await waitFor(() => expect(screen.getAllByRole('button', { name: /Open/ })).toHaveLength(2));
    });
  });

  describe('share (9.4)', () => {
    async function shareWith(env: ShareEnv) {
      const user = userEvent.setup();
      render(<App env={makeEnv({ share: env })} />);
      await openNewCircle(user);
      await user.click(screen.getByRole('button', { name: 'Share circle status' }));
    }

    it('uses the share sheet first', async () => {
      const share = vi.fn().mockResolvedValue(undefined);
      const openUrl = vi.fn();
      await shareWith(shareEnv({ share, online: true, openUrl }));
      await waitFor(() => expect(share).toHaveBeenCalledTimes(1));
      expect((share.mock.calls[0] as [{ text: string }])[0].text).toContain('Ada Ajo');
      expect(openUrl).not.toHaveBeenCalled();
      expect(screen.queryByText(COPIED_TEXT)).not.toBeInTheDocument();
    });

    it('opens a WhatsApp link when online and no share sheet', async () => {
      const openUrl = vi.fn();
      await shareWith(shareEnv({ online: true, openUrl }));
      await waitFor(() => expect(openUrl).toHaveBeenCalledTimes(1));
      expect(openUrl.mock.calls[0]![0]).toMatch(/^https:\/\/wa\.me\/\?text=/);
    });

    it('copies when offline and says so', async () => {
      const copy = vi.fn().mockResolvedValue(undefined);
      await shareWith(shareEnv({ copy }));
      expect(await screen.findByText(COPIED_TEXT)).toBeInTheDocument();
      expect(copy).toHaveBeenCalledTimes(1);
    });

    it('falls back to a read-only text box', async () => {
      await shareWith(shareEnv());
      expect(await screen.findByText(MANUAL_SHARE_TEXT)).toBeInTheDocument();
      const box = screen.getByLabelText('Circle status') as HTMLTextAreaElement;
      expect(box).toHaveAttribute('readonly');
      expect(box.value).toContain('Ada Ajo');
    });

    it('shows nothing when the share is cancelled', async () => {
      const share = vi.fn().mockRejectedValue(Object.assign(new Error('x'), { name: 'AbortError' }));
      const openUrl = vi.fn();
      await shareWith(shareEnv({ share, online: true, openUrl }));
      await waitFor(() => expect(share).toHaveBeenCalled());
      await new Promise((r) => setTimeout(r, 20));
      expect(openUrl).not.toHaveBeenCalled();
      expect(screen.queryByText(COPIED_TEXT)).not.toBeInTheDocument();
      expect(screen.queryByText(MANUAL_SHARE_TEXT)).not.toBeInTheDocument();
    });
  });
});

describe('deliverShare never throws', () => {
  const boom = () => {
    throw new Error('boom');
  };
  const reject = () => Promise.reject(new Error('boom'));

  it('falls through every throwing step to manual', async () => {
    const env: ShareEnv = { share: boom, online: true, openUrl: boom, copy: boom };
    await expect(deliverShare('hi', env)).resolves.toEqual({ kind: 'manual' });
  });

  it('falls through rejecting steps to manual', async () => {
    const env: ShareEnv = { share: reject, online: true, openUrl: boom, copy: reject };
    // openUrl is synchronous, so it can only throw (a rejecting one is covered by share and copy).
    await expect(deliverShare('hi', env)).resolves.toEqual({ kind: 'manual' });
  });

  it('property: any mix of throwing and working steps resolves to an outcome', async () => {
    // **Validates: Requirements 9.4**
    const step = fc.constantFrom('missing', 'throws', 'rejects', 'works');
    const openStep = fc.constantFrom('throws', 'works');
    await fc.assert(
      fc.asyncProperty(step, openStep, step, fc.boolean(), fc.string(), async (s, o, c, online, text) => {
        const asyncStep = (kind: string) =>
          kind === 'throws' ? boom : kind === 'rejects' ? reject : () => Promise.resolve();
        const env: ShareEnv = {
          online,
          openUrl: o === 'throws' ? boom : () => undefined,
          ...(s === 'missing' ? {} : { share: asyncStep(s) }),
          ...(c === 'missing' ? {} : { copy: asyncStep(c) }),
        };
        const outcome = await deliverShare(text, env);
        return ['shared', 'cancelled', 'opened', 'copied', 'manual'].includes(outcome.kind);
      }),
      PROPERTY_OPTIONS,
    );
  });
});
