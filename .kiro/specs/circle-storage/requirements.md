# Requirements: circle-storage
Scope: storage layer only (`src/storage`). No UI, no React. It uses only these domain pieces from circle-rules: `createCircle`, `newLedger`, `recordContribution`, `recordPayout` and `Result`. `src/domain` is not changed.
## Requirement 1: Database
1.1 Use idb to open a database named "candle-circle", version 1, with two object stores: "circles" (keyPath "id") and "ledgers" (keyPath "circleId").
1.2 If IndexedDB is unavailable, every storage function returns the error STORAGE_UNAVAILABLE and never throws.
1.3 Any other failure returns STORAGE_FAILED. Storage functions never throw and never reject.
1.4 Error codes: STORAGE_UNAVAILABLE, STORAGE_FAILED, NOT_FOUND, INVALID_BACKUP, UNSUPPORTED_VERSION, FILE_TOO_LARGE.
## Requirement 2: Circles
2.1 saveCircle(circle) and loadCircle(id), returning Result.
2.2 listCircles() returns Result<{ circles: Circle[]; skipped: number }>. A stored record that does not pass the circle validator is skipped and counted, never thrown.
2.3 deleteCircle(id) deletes the circle and its ledger in ONE transaction. If it does not exist the error is NOT_FOUND.
## Requirement 3: Ledgers
3.1 saveLedger(ledger) and loadLedger(circleId), returning Result. loadLedger returns an empty ledger from newLedger when none is stored yet.
3.2 saveLedger fails with NOT_FOUND when its circle is not stored.
## Requirement 4: Save queue
4.1 All writes go through one queue so that two quick saves finish in the order they were requested. A failed save does not block the saves after it.
4.2 The latest requested ledger is the one that ends up stored.
## Requirement 5: Backup export
5.1 exportBackup(circle, ledger) returns a plain object { format: "candle-circle-backup", backupVersion: 1, circle, ledger }. It is pure.
5.2 backupToJson(backup) returns a string with two-space indentation.
## Requirement 6: Backup import
6.1 parseBackup(text: string) returns Result<{ circle; ledger }>.
6.2 Text longer than 1,000,000 characters is FILE_TOO_LARGE.
6.3 Text that is not valid JSON, is not an object, or has a different "format" value is INVALID_BACKUP. A backupVersion above 1 is UNSUPPORTED_VERSION.
6.4 Keys named "__proto__", "constructor" or "prototype" anywhere in the data make the file INVALID_BACKUP. Unknown extra fields are dropped, not kept.
6.5 The circle is rebuilt through createCircle and the ledger is rebuilt by replaying every contribution and payout in order through recordContribution and recordPayout. If any call returns an error, the whole file is INVALID_BACKUP with that code in the message.
6.6 restoreBackup(parsed, newCircleId, now ids) saves the circle as a NEW circle with the name plus " (restored)" (cut to 40 code points) and never overwrites an existing circle. The caller supplies all new ids and the ledger's circleId is replaced with newCircleId.
## Requirement 7: Testing
7.1 Storage tests use fake-indexeddb with a fresh database per test.
## Requirement 8: Documentation
8.1 Add a "Storage and backup" section to docs/ARCHITECTURE.md.
8.2 The final task adds to KIRO_NOTES.md what this spec found, any bug a property test caught, and the credits this spec used.
## Property-based tests
fast-check, at least 100 runs each, seed logged on failure. Generate valid circles and ledgers by running random valid domain commands.
- P1 ROUND TRIP: for any valid circle and ledger, parseBackup(backupToJson(exportBackup(circle, ledger))) returns an equal circle and ledger.
- P2 NEVER THROWS: for any string (including random JSON-like text, huge text, deep nesting and "__proto__" keys) parseBackup returns a Result and never throws.
- P3 TAMPERING: if a valid backup has one contribution amount changed to break a rule (an overpayment, an unknown member, a payout before the round is full), parseBackup returns INVALID_BACKUP.
- P4 SAVE QUEUE: for any list of ledgers saved without waiting, the stored ledger equals the last one requested.
- P5 RESTORE: restoring a backup never changes any existing circle and always creates exactly one new circle whose name ends with " (restored)".
Add example tests for every error code.
