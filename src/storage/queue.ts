import { err } from '../domain/result';
import type { StorageResult } from './errors';

// One module-level chain. Every write task runs through it, one at a time, in call order.
// The chain never rejects: a throw or rejection inside a task becomes STORAGE_FAILED.
let tail: Promise<unknown> = Promise.resolve();

export function enqueue<T>(
  task: () => Promise<StorageResult<T>>,
): Promise<StorageResult<T>> {
  const run = async (): Promise<StorageResult<T>> => {
    try {
      return await task();
    } catch {
      return err('STORAGE_FAILED', 'The storage task failed.');
    }
  };
  const result = tail.then(run);
  tail = result;
  return result;
}
