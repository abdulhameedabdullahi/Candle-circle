import { describe, expect, it } from 'vitest';
import { createCircle, newLedger } from '../domain/circle';
import type { Circle, Ledger } from '../domain/circle';
import { useFreshDatabase } from '../test/storageHelpers';
import { saveCircle } from './circles';
import { loadLedger, saveLedger } from './ledgers';

function makeCircle(id: string): Circle {
  const built = createCircle({
    id,
    name: 'Family',
    contributionKobo: 500_000,
    memberNames: ['Ada', 'Bola'],
    memberIds: [`${id}-m1`, `${id}-m2`],
  });
  if (!built.ok) throw new Error(built.error.message);
  return built.value;
}

describe('ledgers storage', () => {
  useFreshDatabase();

  it('saves and loads a ledger (3.1)', async () => {
    const circle = makeCircle('c1');
    await saveCircle(circle);
    const ledger: Ledger = {
      circleId: 'c1',
      contributions: [
        {
          id: 'k1',
          roundIndex: 0,
          memberId: 'c1-m1',
          amountKobo: circle.contributionKobo,
          paidAt: '2024-01-01T00:00:00.000Z',
        },
      ],
      payouts: [],
    };
    expect(await saveLedger(ledger)).toEqual({ ok: true, value: undefined });
    expect(await loadLedger('c1')).toEqual({ ok: true, value: ledger });
  });

  it('loads an empty ledger when none is stored (3.1)', async () => {
    await saveCircle(makeCircle('c1'));
    expect(await loadLedger('c1')).toEqual({ ok: true, value: newLedger('c1') });
  });

  it('returns NOT_FOUND when saving a ledger for a missing circle (3.2)', async () => {
    const result = await saveLedger(newLedger('ghost'));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('NOT_FOUND');
    // nothing was stored
    expect(await loadLedger('ghost')).toEqual({ ok: true, value: newLedger('ghost') });
  });
});
