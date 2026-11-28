import { openDB } from 'idb';
import { describe, expect, it } from 'vitest';
import { createCircle, newLedger } from '../domain/circle';
import type { Circle } from '../domain/circle';
import { useFreshDatabase } from '../test/storageHelpers';
import { deleteCircle, listCircles, loadCircle, saveCircle } from './circles';
import { CIRCLES_STORE, DB_NAME, LEDGERS_STORE } from './db';
import { loadLedger, saveLedger } from './ledgers';

function makeCircle(id: string, name = 'Family'): Circle {
  const built = createCircle({
    id,
    name,
    contributionKobo: 500_000,
    memberNames: ['Ada', 'Bola', 'Chi'],
    memberIds: [`${id}-m1`, `${id}-m2`, `${id}-m3`],
  });
  if (!built.ok) throw new Error(built.error.message);
  return built.value;
}

describe('circles storage', () => {
  useFreshDatabase();

  it('saves and loads a circle (2.1)', async () => {
    const circle = makeCircle('c1');
    expect(await saveCircle(circle)).toEqual({ ok: true, value: undefined });
    expect(await loadCircle('c1')).toEqual({ ok: true, value: circle });
  });

  it('overwrites a circle saved with the same id (2.1)', async () => {
    await saveCircle(makeCircle('c1', 'Old'));
    await saveCircle(makeCircle('c1', 'New'));
    const loaded = await loadCircle('c1');
    expect(loaded.ok && loaded.value.name).toBe('New');
  });

  it('lists circles, skipping and counting a bad record (2.2)', async () => {
    const a = makeCircle('a');
    const b = makeCircle('b');
    await saveCircle(a);
    await saveCircle(b);

    const raw = await openDB(DB_NAME);
    await raw.put(CIRCLES_STORE, { id: 'bad', name: 'Broken' });
    await raw.put(CIRCLES_STORE, { id: 'bad2', name: '', members: 'x', schemaVersion: 1 });
    raw.close();

    const listed = await listCircles();
    expect(listed.ok).toBe(true);
    if (listed.ok) {
      expect(listed.value.skipped).toBe(2);
      expect(listed.value.circles.map((c) => c.id).sort()).toEqual(['a', 'b']);
    }
  });

  it('lists an empty database as no circles and none skipped (2.2)', async () => {
    expect(await listCircles()).toEqual({
      ok: true,
      value: { circles: [], skipped: 0 },
    });
  });

  it('deletes a circle and its ledger (2.3)', async () => {
    const circle = makeCircle('c1');
    await saveCircle(circle);
    const ledger = {
      ...newLedger('c1'),
      contributions: [
        {
          id: 'k1',
          roundIndex: 0,
          memberId: 'c1-m1',
          amountKobo: circle.contributionKobo,
          paidAt: '2024-01-01T00:00:00.000Z',
        },
      ],
    };
    expect((await saveLedger(ledger)).ok).toBe(true);

    expect(await deleteCircle('c1')).toEqual({ ok: true, value: undefined });

    const missing = await loadCircle('c1');
    expect(missing.ok).toBe(false);
    const raw = await openDB(DB_NAME);
    expect(await raw.get(LEDGERS_STORE, 'c1')).toBeUndefined();
    raw.close();
    expect(await loadLedger('c1')).toEqual({ ok: true, value: newLedger('c1') });
  });

  it('returns NOT_FOUND when loading a missing circle (2.3)', async () => {
    const result = await loadCircle('nope');
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('NOT_FOUND');
  });

  it('returns NOT_FOUND when deleting a missing circle (2.3)', async () => {
    const result = await deleteCircle('nope');
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('NOT_FOUND');
  });
});
