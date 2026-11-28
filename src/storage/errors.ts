import type { Result } from '../domain/result';

export type StorageErrorCode =
  | 'STORAGE_UNAVAILABLE'
  | 'STORAGE_FAILED'
  | 'NOT_FOUND'
  | 'INVALID_BACKUP'
  | 'UNSUPPORTED_VERSION'
  | 'FILE_TOO_LARGE';

export type StorageResult<T> = Result<T, StorageErrorCode>;
