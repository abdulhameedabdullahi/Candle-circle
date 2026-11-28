import {
  IDBCursor,
  IDBCursorWithValue,
  IDBDatabase,
  IDBFactory,
  IDBIndex,
  IDBKeyRange,
  IDBObjectStore,
  IDBOpenDBRequest,
  IDBRequest,
  IDBTransaction,
  IDBVersionChangeEvent,
} from 'fake-indexeddb';
import { afterEach, beforeEach } from 'vitest';

const globals: Record<string, unknown> = {
  indexedDB: undefined, // replaced with a new IDBFactory per test
  IDBRequest,
  IDBOpenDBRequest,
  IDBDatabase,
  IDBTransaction,
  IDBObjectStore,
  IDBIndex,
  IDBCursor,
  IDBCursorWithValue,
  IDBKeyRange,
  IDBVersionChangeEvent,
};

/**
 * Gives each test a new, empty IndexedDB and installs the other
 * fake-indexeddb classes as globals (idb needs them in node).
 * Previous globals are restored or deleted after each test.
 * Does not import `fake-indexeddb/auto`.
 */
export function useFreshDatabase(): void {
  const saved = new Map<string, { had: boolean; value: unknown }>();
  const target = globalThis as unknown as Record<string, unknown>;

  beforeEach(() => {
    saved.clear();
    for (const name of Object.keys(globals)) {
      saved.set(name, { had: name in target, value: target[name] });
      target[name] = name === 'indexedDB' ? new IDBFactory() : globals[name];
    }
  });

  afterEach(() => {
    for (const [name, { had, value }] of saved) {
      if (had) target[name] = value;
      else delete target[name];
    }
    saved.clear();
  });
}
