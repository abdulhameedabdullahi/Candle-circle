import { describe, expect, it } from 'vitest';
import { createCircle, newLedger } from '../domain/circle';
import type { Circle, Ledger } from '../domain/circle';
import { ok } from '../domain/result';
import { useFreshDatabase } from '../test/storageHelpers';
import { loadCircle, saveCircle } from './circles';
import { loadLedger, saveLedger } from './ledgers';
import { enqueue } from './queue';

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

describe('save queue', () => {
  useFreshDatabase();

  it('finishes two unawaited saves in call order (4.1)', async () => {
    const order: string[] = [];
    const first = enqueue(async () => {
      await new Promise((r) => setTimeout(r, 20));
      order.push('first');
      return ok(1);
    });
    const second = enqueue(async () => {
      order.push('second');
      return ok(2);
    });
    await Promise.all([first, second]);
    expect(order).toEqual(['first', 'second']);
  });

  it('does not let a failed save block the next one (4.2)', async () => {
    const failed = enqueue<number>(async () => {
      throw new Error('boom');
    });
    const next = enqueue(async () => ok(2));
    const failedResult = await failed;
    expect(failedResult.ok).toBe(false);
    if (!failedResult.ok) expect(failedResult.error.code).toBe('STORAGE_FAILED');
    expect(await next).toEqual({ ok: true, value: 2 });
  });

  it('stores the last of several unawaited ledger saves (4.1)', async () => {
    const circle = makeCircle('c1');
    await saveCircle(circle);
    const ledgerWith = (n: number): Ledger => ({
      ...newLedger('c1'),
      contributions: Array.from({ length: n }, (_, i) => ({
        id: `k${i}`,
        roundIndex: 0,
        memberId: 'c1-m1',
        amountKobo: circle.contributionKobo,
        paidAt: '2024-01-01T00:00:00.000Z',
      })),
    });
    const pending = [1, 2, 3, 4].map((n) => saveLedger(ledgerWith(n)));
    const results = await Promise.all(pending);
    expect(results.every((r) => r.ok)).toBe(true);

    const loaded = await loadLedger('c1');
    expect(loaded).toEqual({ ok: true, value: ledgerWith(4) });
  });

  it('stores the last of two unawaited circle saves (4.1)', async () => {
    const a = saveCircle(makeCircle('c1'));
    const b = saveCircle({ ...makeCircle('c1'), name: 'Second' });
    await Promise.all([a, b]);
    const loaded = await loadCircle('c1');
    expect(loaded.ok && loaded.value.name).toBe('Second');
  });
});
