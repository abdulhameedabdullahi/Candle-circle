import type { Circle } from '../domain/circle';
import { err, ok } from '../domain/result';
import { CIRCLES_STORE, LEDGERS_STORE, runStorage } from './db';
import type { StorageResult } from './errors';
import { enqueue } from './queue';
import { rebuildCircle } from './validate';

function deepEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) {
    return false;
  }
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const aKeys = Object.keys(a);
  const bKeys = Object.keys(b);
  if (aKeys.length !== bKeys.length) return false;
  const bRecord = b as Record<string, unknown>;
  const aRecord = a as Record<string, unknown>;
  for (const key of aKeys) {
    if (!Object.prototype.hasOwnProperty.call(bRecord, key)) return false;
    if (!deepEqual(aRecord[key], bRecord[key])) return false;
  }
  return true;
}

export function saveCircle(circle: Circle): Promise<StorageResult<void>> {
  return enqueue(() =>
    runStorage<void>(async (db) => {
      await db.put(CIRCLES_STORE, circle);
      return ok(undefined);
    }),
  );
}

export function loadCircle(id: string): Promise<StorageResult<Circle>> {
  return runStorage<Circle>(async (db) => {
    const raw: unknown = await db.get(CIRCLES_STORE, id);
    if (raw === undefined) return err('NOT_FOUND', 'That circle was not found.');
    const rebuilt = rebuildCircle(raw);
    if (!rebuilt.ok) {
      return err('STORAGE_FAILED', 'The saved circle could not be read.');
    }
    return ok(rebuilt.value);
  });
}

export function listCircles(): Promise<
  StorageResult<{ circles: Circle[]; skipped: number }>
> {
  return runStorage<{ circles: Circle[]; skipped: number }>(async (db) => {
    const records: unknown[] = await db.getAll(CIRCLES_STORE);
    const circles: Circle[] = [];
    let skipped = 0;
    for (const record of records) {
      const rebuilt = rebuildCircle(record);
      if (rebuilt.ok && deepEqual(record, rebuilt.value)) {
        circles.push(rebuilt.value);
      } else {
        skipped += 1;
      }
    }
    return ok({ circles, skipped });
  });
}

export function deleteCircle(id: string): Promise<StorageResult<void>> {
  return enqueue(() =>
    runStorage<void>(async (db) => {
      const tx = db.transaction([CIRCLES_STORE, LEDGERS_STORE], 'readwrite');
      const existing: unknown = await tx.objectStore(CIRCLES_STORE).get(id);
      if (existing === undefined) {
        await tx.done;
        return err('NOT_FOUND', 'That circle was not found.');
      }
      await tx.objectStore(CIRCLES_STORE).delete(id);
      await tx.objectStore(LEDGERS_STORE).delete(id);
      await tx.done;
      return ok(undefined);
    }),
  );
}
