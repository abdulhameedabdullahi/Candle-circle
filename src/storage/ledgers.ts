import type { Ledger } from '../domain/circle';
import { newLedger } from '../domain/circle';
import { err, ok } from '../domain/result';
import { CIRCLES_STORE, LEDGERS_STORE, runStorage } from './db';
import type { StorageResult } from './errors';
import { enqueue } from './queue';

export function saveLedger(ledger: Ledger): Promise<StorageResult<void>> {
  return enqueue(() =>
    runStorage<void>(async (db) => {
      const tx = db.transaction([CIRCLES_STORE, LEDGERS_STORE], 'readwrite');
      const circle: unknown = await tx.objectStore(CIRCLES_STORE).get(ledger.circleId);
      if (circle === undefined) {
        await tx.done;
        return err('NOT_FOUND', 'That circle was not found.');
      }
      await tx.objectStore(LEDGERS_STORE).put(ledger);
      await tx.done;
      return ok(undefined);
    }),
  );
}

export function loadLedger(circleId: string): Promise<StorageResult<Ledger>> {
  return runStorage<Ledger>(async (db) => {
    const stored: unknown = await db.get(LEDGERS_STORE, circleId);
    if (stored === undefined) return ok(newLedger(circleId));
    return ok(stored as Ledger);
  });
}
