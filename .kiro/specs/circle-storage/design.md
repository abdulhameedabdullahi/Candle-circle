# Design: circle-storage
Everything lives in `src/storage`, built on idb, `Result` (`src/domain/result.ts`) and four domain functions: `createCircle`, `newLedger`, `recordContribution`, `recordPayout`. Types `Circle`, `Ledger`, `Member`, `Contribution` and `Payout` are imported as types only. `src/domain` is not edited. No React, no UI, no clock, no randomness. Ids come in as arguments.
## Reading decisions
The requirements leave a few points open. These are the choices this design makes.
- **6.6 `now ids`** is read as a typo for "new ids" ("The caller supplies all new ids"). The signature is `restoreBackup(parsed, newCircleId, newIds)`. If a clock was meant, this needs a change.
- **"Characters" in 6.2** means `text.length` (UTF-16 units), checked before any parsing.
- **"The circle validator" in 2.2** is `rebuildCircle` (below): the stored record is run through `createCircle` and must come back equal. It is the same code that `parseBackup` uses.
- **A stored circle that fails the validator** is skipped by `listCircles`. `loadCircle` returns `STORAGE_FAILED` for it, with a plain message.
- **Caller mistakes in `restoreBackup`** (wrong id counts, duplicate ids, a `newCircleId` already stored) return `STORAGE_FAILED`, because the six codes in 1.4 are the whole set.
- **Messages** avoid the word "ledger" (plain-language steering). Identifiers keep the name the requirements use.
## Error codes and result
```ts
export type StorageErrorCode =
  | 'STORAGE_UNAVAILABLE' | 'STORAGE_FAILED' | 'NOT_FOUND'
  | 'INVALID_BACKUP' | 'UNSUPPORTED_VERSION' | 'FILE_TOO_LARGE';
export type StorageResult<T> = Result<T, StorageErrorCode>;
```
Every function in the table returns `StorageResult` or a plain value and never throws or rejects.
## Files
| File | Content |
| --- | --- |
| `errors.ts` | `StorageErrorCode` and `StorageResult`. Code uses `ok` and `err` from `result.ts`. |
| `db.ts` | `DB_NAME`, `DB_VERSION`, store names, `runStorage` (guard) |
| `queue.ts` | `enqueue` (the one write queue) |
| `validate.ts` | `rebuildCircle` (shared by `listCircles` and `parseBackup`) |
| `circles.ts` | `saveCircle`, `loadCircle`, `listCircles`, `deleteCircle` |
| `ledgers.ts` | `saveLedger`, `loadLedger` |
| `backup.ts` | `exportBackup`, `backupToJson`, `parseBackup` |
| `restore.ts` | `restoreBackup` |
| `index.ts` | public exports |
## Database (requirement 1)
- `openDB('candle-circle', 1, { upgrade })` creates `circles` (keyPath `id`) and `ledgers` (keyPath `circleId`).
- `runStorage(work)` is the only place that opens the database. It checks `typeof indexedDB === 'undefined'` at call time and returns `STORAGE_UNAVAILABLE`. It then opens a connection, runs `work(db)`, and closes the connection in `finally`. Any thrown or rejected error becomes `STORAGE_FAILED`. Nothing is cached, so a test can swap in a fresh database and a missing `indexedDB` is noticed on every call.
- Inside a transaction `work` awaits only idb promises, so the transaction does not close early. It ends with `await tx.done`.
- Expected outcomes (`NOT_FOUND`) are returned as values. The code uses no `throw`.
## Circles (requirement 2)
| Function | Returns |
| --- | --- |
| `saveCircle(circle)` | `Promise<StorageResult<void>>`. Uses `put`, so saving again replaces. Goes through the queue. |
| `loadCircle(id)` | `Promise<StorageResult<Circle>>`. `NOT_FOUND` when absent. |
| `listCircles()` | `Promise<StorageResult<{ circles: Circle[]; skipped: number }>>`. |
| `deleteCircle(id)` | `Promise<StorageResult<void>>`. Goes through the queue. |
`rebuildCircle(raw: unknown): StorageResult<Circle>` checks the shape (strings, array of `{ id, name }`, number amount, `schemaVersion === 1`), then calls `createCircle` with `memberNames` and `memberIds`. A `createCircle` error is returned as `INVALID_BACKUP` with that code in the message. For `listCircles` the stored record must also deep-equal the rebuilt circle, so a record with an unclean name counts as skipped. `listCircles` returns circles in the order the store gives them (by id).
`deleteCircle` opens one `readwrite` transaction over both stores, reads the circle, returns `NOT_FOUND` if it is absent (nothing written), otherwise deletes the circle and the ledger and awaits `tx.done`.
## Ledgers (requirement 3)
- `saveLedger(ledger)`: one `readwrite` transaction over both stores. It reads `circles` by `ledger.circleId`. If absent, `NOT_FOUND` and nothing is written. Otherwise `put` into `ledgers`. Goes through the queue.
- `loadLedger(circleId)`: returns the stored ledger, or `newLedger(circleId)` when none is stored. It does not check that the circle exists.
- Stored ledgers are not re-validated on load. Replay checking happens only on import. This is a known limit.
## Save queue (requirement 4)
```ts
export function enqueue<T>(task: () => Promise<StorageResult<T>>): Promise<StorageResult<T>>;
```
One module-level promise chain. Each call appends `tail = tail.then(run)`, where `run` calls the task inside try/catch and returns `STORAGE_FAILED` for any throw. The chain therefore never rejects, so a failed save cannot block the next one. Tasks run one at a time in call order, so the last requested ledger is the last written (4.2). `saveCircle`, `saveLedger`, `deleteCircle` and `restoreBackup` all use `enqueue`. Reads do not.
The queue holds no database state, so a fresh database per test does not need a queue reset.
## Backup (requirements 5 and 6)
```ts
export interface Backup { format: 'candle-circle-backup'; backupVersion: 1; circle: Circle; ledger: Ledger }
export interface ParsedBackup { circle: Circle; ledger: Ledger }
```
- `exportBackup(circle, ledger): Backup` copies every field by hand into new plain objects and arrays. It reads no clock and touches no storage. The inputs are not changed and share no references with the result.
- `backupToJson(backup): string` is `JSON.stringify(backup, null, 2)`. It takes a typed `Backup`, so it has no expected failure and returns a plain string.
### `parseBackup(text)` check order
Each step returns at the first failure. The whole function sits inside a try/catch that returns `INVALID_BACKUP`, so it never throws (P2).
1. `text` is not a string: `INVALID_BACKUP`.
2. `text.length > 1_000_000`: `FILE_TOO_LARGE`. This runs before parsing.
3. `JSON.parse` fails: `INVALID_BACKUP`.
4. Value is `null`, an array or not an object: `INVALID_BACKUP`.
5. Forbidden key scan: `__proto__`, `constructor` or `prototype` as an own key at any depth: `INVALID_BACKUP`. The walk uses an explicit stack, not recursion, so deep nesting cannot overflow the call stack. `JSON.parse` makes `__proto__` an own key, so the scan sees it.
6. `format !== 'candle-circle-backup'`: `INVALID_BACKUP`.
7. `backupVersion` not a number: `INVALID_BACKUP`. Above 1: `UNSUPPORTED_VERSION`. Not equal to 1 (0, negative, fractions): `INVALID_BACKUP`.
8. Circle: `rebuildCircle(data.circle)`. Only known fields are read, so extra fields are dropped.
9. Ledger shape: `ledger.circleId === circle.id`, `contributions` and `payouts` are arrays of objects with the right field types. Else `INVALID_BACKUP`. Only known fields are copied.
10. Replay. Start from `newLedger(circle.id)`. Walk the contributions in order. Before each contribution, replay every pending payout whose `roundIndex` is lower than the contribution's round, then call `recordContribution`. After the last contribution, replay the remaining payouts. This is the only order the domain allows, because a payout needs a full round and a contribution needs an open round. Any domain error: `INVALID_BACKUP`, message `"<what> was refused: <CODE>"`.
11. After each `recordPayout`, the new payout's `recipientId` and `amountKobo` must equal the values written in the file. A difference is `INVALID_BACKUP`. The domain sets these two values itself, so without this check a changed payout would be silently replaced.
Tampering note (P3): lowering a contribution in a round that has no payout yet breaks no rule, so it is valid and parses. The P3 generator only picks changes that break a rule: an amount raised past the contribution (`OVERPAYMENT`), a changed `memberId` (`UNKNOWN_MEMBER`), and a lowered amount in a round that has a payout (`ROUND_NOT_FULL`).
Replay cost is quadratic in the number of entries. The 1,000,000 character cap bounds it to about 12,000 entries.
## Restore (requirement 6.6)
```ts
export interface RestoreIds { memberIds: string[]; contributionIds: string[]; payoutIds: string[] }
export function restoreBackup(parsed: ParsedBackup, newCircleId: string, newIds: RestoreIds): Promise<StorageResult<ParsedBackup>>;
```
- Everything runs inside one `enqueue` task and one `readwrite` transaction over both stores.
- Check the id counts first: `memberIds.length` equals the member count, `contributionIds.length` and `payoutIds.length` equal the entry counts. A mismatch returns `STORAGE_FAILED`.
- Name: `Array.from(sanitised name).slice(0, 29).join('').trim() + ' (restored)'`. The suffix is 11 code points, so the whole name is at most 40 and always ends with " (restored)" (P5). `createCircle` runs on it, so the name is sanitised again.
- Circle: `createCircle` with `newCircleId`, the new name, the same contribution, the same member names and `newIds.memberIds`.
- Ledger: `newLedger(newCircleId)`, then the same replay as import, with each member id mapped to its new id and each entry id replaced from `newIds`. Dates and amounts are kept. A domain error returns `STORAGE_FAILED` with the code in the message.
- In the transaction: `get` `circles[newCircleId]`. If it exists, return `STORAGE_FAILED` and write nothing. Otherwise `add` the circle and `add` the ledger. Using the read and `add` in one transaction means no existing circle can be overwritten, even by a racing tab.
## Tests (requirement 7)
Files in `src/storage`: `db.test.ts`, `circles.test.ts`, `ledgers.test.ts`, `queue.test.ts`, `backup.test.ts`, `restore.test.ts`, `errorCodes.test.ts`, `storage.property.test.ts`. Helpers in `src/test`: `storageHelpers.ts` and `storageArbitraries.ts`.
- **Fresh database per test.** `storageHelpers.ts` has `useFreshDatabase()`. In `beforeEach` it sets `globalThis.indexedDB = new IDBFactory()` (from `fake-indexeddb`), so each test starts empty. In `afterEach` it restores the previous value. The helper also installs the other fake-indexeddb classes (`IDBRequest`, `IDBKeyRange`, etc.) as globals, because `idb` needs them in the node environment. No test imports `fake-indexeddb/auto`.
- **Unavailable.** `vi.stubGlobal('indexedDB', undefined)`, then every function is called and must return `STORAGE_UNAVAILABLE`.
- **STORAGE_FAILED.** `indexedDB` is stubbed with an object whose `open` throws. A second case makes `open` report an error.
- **Generators.** `storageArbitraries.ts` builds a valid circle with `createCircle` (names and amount from `validMembersArb` and `contributionArb` in `src/test/arbitraries.ts`). It then runs a list of random commands. Each command tries to pay a member some or all of what they still owe this round, and pays out as soon as the round is full. Every command goes through `recordContribution` or `recordPayout`, and only `ok` results are kept. The helper counts owed amounts with plain integer sums. Ids are `m0`, `c0`, `p0`, and dates are made from an integer so no random or clock call is needed. Circle sizes are mostly 2 to 8 members, sometimes up to 30, so some runs reach a full cycle.
- Properties use the shared `PROPERTY_OPTIONS` (200 runs) from `src/test/arbitraries.ts`. fast-check prints the seed and path of a failing run. Each property has a `**Validates: Requirements X.Y**` comment. Database properties set a longer test timeout.
- **P1** generated circle and ledger, export, to JSON, parse: deep equal.
- **P2** `fc.string`, JSON-like text (`fc.json`, `fc.object` stringified), text over 1,000,000 characters, nesting about 100,000 levels deep, and text with `"__proto__"` keys. `parseBackup` returns an object with `ok` and never throws.
- **P3** take a valid backup that has at least one contribution, apply one of the three rule-breaking changes, parse, expect `INVALID_BACKUP`. The cases that need a payout generate only ledgers that have one.
- **P4** one saved circle, a list of 1 to 20 ledgers for it, `saveLedger` called for all without awaiting, then `await Promise.all`. `loadLedger` deep-equals the last one.
- **P5** save 0 to 3 other circles with ledgers. Parse a generated backup, restore it with fresh ids. The existing circles and ledgers are deep-equal before and after, the circle count grows by exactly one, and the new name ends with " (restored)".
- **Examples:** `errorCodes.test.ts` has a table with one case for each of the six codes, and a test fails if a code is missing from the table. Other example files cover each acceptance criterion in 1 to 6: queue order and a failed save not blocking, delete in one transaction, skipped records counted, `NOT_FOUND` for `saveLedger`, `FILE_TOO_LARGE` at 1,000,001 and not at 1,000,000, each forbidden key, extra fields dropped, and a restore that is refused when `newCircleId` is taken.
Per tech.md, a failing test is shown to the user before it is edited.
## Money rules
Amounts stay integer kobo. Storage never adds, splits or rounds money. Every sum and check comes from the domain through replay, which is how money rules 3, 4 and 5 are enforced on import.
## Docs
`docs/ARCHITECTURE.md` gets a "Storage and backup" section: the stores, the six codes, the queue, the backup format and the import check order. `KIRO_NOTES.md` gets a new row and a "circle-storage findings" section.
