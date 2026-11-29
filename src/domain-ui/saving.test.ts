import { afterEach, describe, expect, it, vi } from 'vitest';
import { createCircle, newLedger } from '../domain/circle';
import { loadCircle, loadLedger, saveCircle } from '../storage';
import { useFreshDatabase } from '../test/storageHelpers';
import { persist } from './saving';

const built = createCircle({
  id: 'c1',
  name: 'Family',
  contributionKobo: 500_000,
  memberNames: ['Ada', 'Bola'],
  memberIds: ['m1', 'm2'],
});
if (!built.ok) throw new Error(built.error.message);
const circle = built.value;
const ledger = newLedger(circle.id);

describe('persist (8.1 to 8.3)', () => {
  useFreshDatabase();
  afterEach(() => vi.unstubAllGlobals());

  it("saves the circle and ledger when the circle is not stored yet", async () => {
    expect(await persist(circle, ledger, false)).toBe('saved');
    expect((await loadCircle('c1')).ok).toBe(true);
    expect((await loadLedger('c1')).ok).toBe(true);
  });

  it('saves only the ledger when the circle is already stored', async () => {
    await saveCircle(circle);
    expect(await persist(circle, ledger, true)).toBe('saved');
    expect((await loadLedger('c1')).ok).toBe(true);
  });

  it("returns 'failed' when the ledger has no stored circle", async () => {
    expect(await persist(circle, ledger, true)).toBe('failed');
  });

  it("returns 'unavailable' when IndexedDB is missing", async () => {
    vi.stubGlobal('indexedDB', undefined);
    expect(await persist(circle, ledger, false)).toBe('unavailable');
  });

  it("returns 'failed' when opening the database throws", async () => {
    vi.stubGlobal('indexedDB', {
      open: () => {
        throw new Error('boom');
      },
    });
    expect(await persist(circle, ledger, true)).toBe('failed');
  });
});
