# Tasks: circle-storage
Three batches. Stop and commit between batches. Never edit a failing test without showing the failure first. Do not change `src/domain`.
## Batch 1: database, circles, ledgers, queue, tests
**STOP: commit anything uncommitted (including this spec) before starting Batch 1.**
- [x] 1. Add test helpers
  - Create `src/test/storageHelpers.ts` with `useFreshDatabase()`: a new `IDBFactory` from `fake-indexeddb` in `beforeEach`, the old value restored in `afterEach`.
  - _Requirements: 7.1_
- [x] 2. Add error types in `src/storage/errors.ts`
  - `StorageErrorCode` (six codes) and `StorageResult<T>`.
  - _Requirements: 1.4_
- [x] 3. Implement the database guard in `src/storage/db.ts`
  - `DB_NAME`, `DB_VERSION`, store names, and `runStorage(work)`: opens with idb, creates both stores, closes in `finally`.
  - `STORAGE_UNAVAILABLE` when `indexedDB` is missing. `STORAGE_FAILED` for anything else. Never throws or rejects.
  - _Requirements: 1.1, 1.2, 1.3_
- [x] 4. Implement the save queue in `src/storage/queue.ts`
  - One promise chain that never rejects. A throw inside a task becomes `STORAGE_FAILED` and the next task still runs.
  - _Requirements: 4.1, 4.2_
- [x] 5. Implement the circle validator in `src/storage/validate.ts`
  - `rebuildCircle(raw)`: shape check, then `createCircle`. A domain error becomes `INVALID_BACKUP` with the code in the message.
  - _Requirements: 2.2, 6.5_
- [x] 6. Implement circles in `src/storage/circles.ts`
  - `saveCircle` (queued), `loadCircle`, `listCircles` (skipped count), `deleteCircle` (queued, one transaction over both stores, `NOT_FOUND`).
  - _Requirements: 2.1, 2.2, 2.3_
- [x] 7. Implement ledgers in `src/storage/ledgers.ts`
  - `saveLedger` (queued, `NOT_FOUND` when the circle is missing, one transaction), `loadLedger` (`newLedger` when none is stored).
  - _Requirements: 3.1, 3.2_
- [x] 8. Write example tests for Batch 1
  - `db.test.ts`: database name, version and stores, `STORAGE_UNAVAILABLE`, `STORAGE_FAILED`, nothing throws.
  - `circles.test.ts`: save, load, list with a bad record skipped and counted, delete removes the ledger too, `NOT_FOUND`.
  - `ledgers.test.ts`: save, load, empty ledger when none, `NOT_FOUND`.
  - `queue.test.ts`: two unawaited saves finish in order, a failed save does not block the next, the last ledger is stored.
  - _Requirements: 1.1 to 1.3, 2.1 to 2.3, 3.1, 3.2, 4.1, 4.2, 7.1_
- [x] 9. Check Batch 1
  - Run `npm run typecheck`
  - Run `npm test`
  - Run `npm run build`
## Batch 2: export, parse, restore, P1 to P5
**STOP: commit Batch 1 before starting Batch 2.**
- [~] 10. Implement export in `src/storage/backup.ts`
  - `exportBackup` (pure, hand copy) and `backupToJson` (two-space indent).
  - _Requirements: 5.1, 5.2_
- [~] 11. Implement `parseBackup` in `src/storage/backup.ts`
  - Follow the check order in design.md: type, size, JSON, object, forbidden keys (iterative scan), format, version, circle, ledger shape, replay, payout match.
  - Replay in the order the domain allows. A domain error is `INVALID_BACKUP` with the code in the message. Extra fields are dropped.
  - _Requirements: 6.1 to 6.5_
- [~] 12. Implement `restoreBackup` in `src/storage/restore.ts`
  - Queued, one transaction, `add` after a `get` check so nothing is overwritten. Name is cut to 29 code points plus " (restored)". New ids from `RestoreIds`. `ledger.circleId` becomes `newCircleId`.
  - Add `src/storage/index.ts` with the public exports.
  - _Requirements: 6.6_
- [~] 13. Add generators in `src/test/storageArbitraries.ts`
  - Valid circle and ledger from random valid domain commands. Only `createCircle`, `newLedger`, `recordContribution` and `recordPayout` build the data.
  - _Requirements: Property-based tests (generation rule)_
- [~] 14. Write example tests for backup and restore
  - `backup.test.ts`: export shape and purity, two-space JSON, each parse failure, size limit at 1,000,000 and 1,000,001, each forbidden key, extra fields dropped, replay error code in the message.
  - `restore.test.ts`: new circle, name suffix and 40 code point cut, new ids, `circleId` replaced, an existing `newCircleId` is refused and nothing changes.
  - _Requirements: 5.1, 5.2, 6.1 to 6.6_
- [~] 15. Write property tests P1 to P5 in `src/storage/storage.property.test.ts`
  - P1 round trip, P2 never throws, P3 tampering, P4 save queue, P5 restore.
  - Use the shared `PROPERTY_OPTIONS`. Add a `**Validates: Requirements X.Y**` comment to each.
  - _Requirements: 4.2, 5.x, 6.x, 7.1_
- [~] 16. Check Batch 2
  - Run `npm run typecheck`
  - Run `npm test`
  - Run `npm run build`
## Batch 3: error code tests, docs, notes
**STOP: commit Batch 2 before starting Batch 3.**
- [~] 17. Write one example test for every error code in `src/storage/errorCodes.test.ts`
  - A table of the six codes, each with a call that returns it. The test fails if a code is missing from the table.
  - _Requirements: 1.2, 1.3, 1.4, 2.3, 3.2, 6.2, 6.3_
- [~] 18. Add a "Storage and backup" section to `docs/ARCHITECTURE.md`
  - Stores, six codes, queue, backup format, import check order, the restore rules.
  - _Requirements: 8.1_
- [~] 19. Final task: update `KIRO_NOTES.md`, then check
  - Add a row and a "circle-storage findings" section: what the spec found, any bug a property test caught (or "none"), and the credits used. If credits cannot be read, write "NOT RECORDED" and say so.
  - Run `npm run typecheck`
  - Run `npm test`
  - Run `npm run build`
  - _Requirements: 8.2_
