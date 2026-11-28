import { openDB } from 'idb';
import type { IDBPDatabase } from 'idb';
import { err } from '../domain/result';
import type { StorageResult } from './errors';

export const DB_NAME = 'candle-circle';
export const DB_VERSION = 1;
export const CIRCLES_STORE = 'circles';
export const LEDGERS_STORE = 'ledgers';

/**
 * The only place that opens the database. Checks for IndexedDB on every call,
 * opens a fresh connection, runs `work`, and always closes the connection.
 * Never throws or rejects.
 */
export async function runStorage<T>(
  work: (db: IDBPDatabase) => Promise<StorageResult<T>>,
): Promise<StorageResult<T>> {
  if (typeof indexedDB === 'undefined') {
    return err('STORAGE_UNAVAILABLE', 'Saving on this device is not available.');
  }
  let db: IDBPDatabase | undefined;
  try {
    db = await openDB(DB_NAME, DB_VERSION, {
      upgrade(upgradeDb) {
        if (!upgradeDb.objectStoreNames.contains(CIRCLES_STORE)) {
          upgradeDb.createObjectStore(CIRCLES_STORE, { keyPath: 'id' });
        }
        if (!upgradeDb.objectStoreNames.contains(LEDGERS_STORE)) {
          upgradeDb.createObjectStore(LEDGERS_STORE, { keyPath: 'circleId' });
        }
      },
    });
    return await work(db);
  } catch {
    return err('STORAGE_FAILED', 'Something went wrong while saving. Please try again.');
  } finally {
    try {
      db?.close();
    } catch {
      // closing must never throw
    }
  }
}
