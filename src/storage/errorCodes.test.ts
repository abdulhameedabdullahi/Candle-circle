import { describe, expect, it, vi } from 'vitest';
import { ok } from '../domain/result';
import { useFreshDatabase } from '../test/storageHelpers';
import { parseBackup } from './backup';
import { loadCircle } from './circles';
import { runStorage } from './db';
import type { StorageErrorCode, StorageResult } from './errors';

const ALL_CODES: readonly StorageErrorCode[] = [
  'STORAGE_UNAVAILABLE',
  'STORAGE_FAILED',
  'NOT_FOUND',
  'INVALID_BACKUP',
  'UNSUPPORTED_VERSION',
  'FILE_TOO_LARGE',
];

/** Each code maps to a call that returns it. A missing key is a type error. */
const TABLE: Record<StorageErrorCode, () => Promise<StorageResult<unknown>>> = {
  STORAGE_UNAVAILABLE: async () => {
    vi.stubGlobal('indexedDB', undefined);
    try {
      return await loadCircle('c1');
    } finally {
      vi.unstubAllGlobals();
    }
  },
  STORAGE_FAILED: () =>
    runStorage<number>(async () => {
      throw new Error('inside work');
    }),
  NOT_FOUND: () => loadCircle('missing'),
  INVALID_BACKUP: async () => parseBackup('not json'),
  UNSUPPORTED_VERSION: async () =>
    parseBackup(JSON.stringify({ format: 'candle-circle-backup', backupVersion: 2 })),
  FILE_TOO_LARGE: async () => parseBackup('x'.repeat(1_000_001)),
};

describe('storage error codes', () => {
  useFreshDatabase();

  it('has a table entry for every code (1.2, 1.3, 1.4, 2.3, 3.2, 6.2, 6.3)', () => {
    expect(Object.keys(TABLE).sort()).toEqual([...ALL_CODES].sort());
  });

  it.each(ALL_CODES)('%s is returned by its call', async (code) => {
    const result = await TABLE[code]();
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe(code);
  });

  it('keeps ok() results out of the table', async () => {
    expect((await runStorage(async () => ok(1))).ok).toBe(true);
  });
});
