import { openDB } from 'idb';
import { describe, expect, it, vi } from 'vitest';
import { useFreshDatabase } from '../test/storageHelpers';
import {
  CIRCLES_STORE,
  DB_NAME,
  DB_VERSION,
  LEDGERS_STORE,
  runStorage,
} from './db';
import { ok } from '../domain/result';

describe('runStorage', () => {
  useFreshDatabase();

  it('opens the candle-circle database at version 1 with both stores (1.1)', async () => {
    expect(DB_NAME).toBe('candle-circle');
    expect(DB_VERSION).toBe(1);
    const result = await runStorage(async (db) => ok(db.name));
    expect(result).toEqual({ ok: true, value: 'candle-circle' });

    const db = await openDB(DB_NAME);
    try {
      expect(db.version).toBe(1);
      expect([...db.objectStoreNames].sort()).toEqual(
        [CIRCLES_STORE, LEDGERS_STORE].sort(),
      );
      expect(CIRCLES_STORE).toBe('circles');
      expect(LEDGERS_STORE).toBe('ledgers');
    } finally {
      db.close();
    }
  });

  it('returns STORAGE_UNAVAILABLE when indexedDB is missing (1.2)', async () => {
    vi.stubGlobal('indexedDB', undefined);
    try {
      const work = vi.fn(async () => ok(1));
      const result = await runStorage(work);
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error.code).toBe('STORAGE_UNAVAILABLE');
      expect(work).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('returns STORAGE_FAILED when open throws (1.3)', async () => {
    vi.stubGlobal('indexedDB', {
      open: () => {
        throw new Error('boom');
      },
    });
    try {
      const result = await runStorage(async () => ok(1));
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error.code).toBe('STORAGE_FAILED');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('returns STORAGE_FAILED when open reports an error (1.3)', async () => {
    vi.stubGlobal('indexedDB', {
      open: () => {
        const request = new EventTarget() as EventTarget & { error: unknown };
        request.error = new Error('open failed');
        setTimeout(() => request.dispatchEvent(new Event('error')), 0);
        return request;
      },
    });
    try {
      const result = await runStorage(async () => ok(1));
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error.code).toBe('STORAGE_FAILED');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('returns STORAGE_FAILED and does not throw when the work throws (1.3)', async () => {
    const result = await runStorage<number>(async () => {
      throw new Error('inside work');
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('STORAGE_FAILED');
  });
});
