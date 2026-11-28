# Architecture

Layers, from the inside out.

1. `src/domain`: pure rules and types. No clock, no randomness, no DOM.
2. Ids, timestamps and random numbers are passed into the domain.
3. Every fallible domain function returns `Result`.
4. Money is integer kobo (`Kobo`), never a float.
5. `src/storage`: saves and loads data in IndexedDB through idb.
6. `src/domain-ui`: turns domain data into things the screen can show.
7. `src/components`: React parts, such as the candles and the pot.
8. `src/theme`: colours and motion. Palette must pass contrast tests.
9. `src/pwa`: offline and install setup.
10. Dependencies point inward: UI and storage use the domain, never the reverse.

## Circle rules

All circle rules live in `src/domain/circle.ts`. It uses `Result` and the Kobo helpers, and reads no clock, randomness, DOM or storage. Ids, timestamps and random numbers come in as arguments. Nothing throws for an expected failure. Every function that can fail returns `CircleResult<T>`, which is `Result<T, CircleErrorCode>`.

### Types

- `Member`: `{ id, name }`.
- `Circle`: `{ id, name, contributionKobo, members, schemaVersion: 1 }`. `members` is in payout order: round `i` pays `members[i]`.
- `Contribution`: `{ id, roundIndex, memberId, amountKobo, paidAt }`.
- `Payout`: `{ id, roundIndex, recipientId, amountKobo, paidAt }`.
- `Ledger`: `{ circleId, contributions, payouts }`.
- `CircleErrorCode`: 17 codes: `INVALID_NAME`, `INVALID_AMOUNT`, `TOO_FEW_MEMBERS`, `TOO_MANY_MEMBERS`, `DUPLICATE_MEMBER`, `ID_COUNT_MISMATCH`, `NOT_ENOUGH_RANDOMS`, `UNKNOWN_MEMBER`, `INVALID_ROUND`, `FUTURE_ROUND`, `ROUND_CLOSED`, `OVERPAYMENT`, `NOT_CURRENT_ROUND`, `ROUND_NOT_FULL`, `ALREADY_PAID_OUT`, `DUPLICATE_ID`, `CYCLE_COMPLETE`.

### Functions

| Function | Returns |
| --- | --- |
| `sanitiseName(raw)` | `string`. Empty means invalid. |
| `createCircle(input)` | `CircleResult<Circle>` |
| `orderByDraw(members, randoms)` | `CircleResult<Member[]>` |
| `newLedger(circleId)` | `Ledger` |
| `currentRoundIndex(circle, ledger)` | `number \| null`. `null` when every round is paid out. |
| `cycleProgress(circle, ledger)` | `{ roundsPaidOut, totalRounds, complete }` |
| `recordContribution(circle, ledger, cmd)` | `CircleResult<Ledger>` |
| `recordPayout(circle, ledger, cmd)` | `CircleResult<Ledger>` |
| `roundSummary(circle, ledger, roundIndex)` | `CircleResult<RoundSummary>` |
| `behindMembers(circle, ledger)` | `Member[]`. Empty when the cycle is complete. |
| `heldKobo(ledger)` | `CircleResult<Kobo>` |

`recordContribution` and `recordPayout` return a new ledger and never change the one passed in. On an error the caller keeps the original ledger. Ids must be unique across contributions and payouts together.

### Name sanitising

`sanitiseName` removes control and bidi characters, applies NFC, collapses whitespace runs to one space, trims, keeps the first 40 code points, then trims again. Tab and newline count as controls and are removed. The final trim keeps the function idempotent. `createCircle` stores the sanitised names.

### Check order

Each function returns the first failure in this order.

- `createCircle`: contribution (`INVALID_AMOUNT`, also when the pot is unsafe), member count on `memberNames` (`TOO_FEW_MEMBERS` below 2, `TOO_MANY_MEMBERS` above 30), `ID_COUNT_MISMATCH`, `DUPLICATE_ID`, `INVALID_NAME` (circle name, then each member in order), `DUPLICATE_MEMBER` (compared after sanitising and lower-casing).
- `orderByDraw`: `NOT_ENOUGH_RANDOMS` when there are fewer than `members.length - 1` numbers, then `INVALID_AMOUNT` if any supplied number is not finite or not in [0, 1). Extra numbers are checked but unused. It is a Fisher-Yates shuffle on a copy.
- `recordContribution`: `INVALID_AMOUNT`, `INVALID_ROUND`, `CYCLE_COMPLETE`, `FUTURE_ROUND`, `ROUND_CLOSED`, `UNKNOWN_MEMBER`, `DUPLICATE_ID`, `OVERPAYMENT`.
- `recordPayout`: `INVALID_ROUND`, `CYCLE_COMPLETE`, `ALREADY_PAID_OUT`, `NOT_CURRENT_ROUND`, `ROUND_NOT_FULL`, `DUPLICATE_ID`.

Two results follow from the order. A repeat payout for a round that is not the last gives `ALREADY_PAID_OUT`, and a repeat payout for the last round gives `CYCLE_COMPLETE`. A replayed contribution id gives `DUPLICATE_ID` before `OVERPAYMENT`.

### Pot and conservation rules

- `contributionKobo` must be a safe integer from 1 to `MAX_KOBO` (1,000,000,000).
- The pot is `mulKobo(contributionKobo, members.length)`. With 30 members it can pass `MAX_KOBO`, so the pot is never run through `koboFromInt`. Only a non-safe integer pot is rejected.
- A member can pay a round in parts, but the parts for one member and one round never add up to more than `contributionKobo` (`OVERPAYMENT`).
- A contribution can go only to the current round. Earlier rounds are closed and later rounds are not open.
- A payout needs the round to hold exactly the pot. The recipient is `members[roundIndex]` and the amount is the pot. The caller sets neither.
- Only the current round, the lowest round with no payout, can be paid out. Payouts therefore run in member order, and there are never more payouts than members.
- Money held is total contributed minus total paid out (`heldKobo`). It never goes below zero, and it is 0 after a full cycle.
- `roundSummary` and `heldKobo` return `INVALID_AMOUNT` for a corrupt ledger: an unsafe sum, a member over their share, a round over the pot, or more paid out than collected. `roundSummary` returns `INVALID_ROUND` for a round outside the circle.
- Differences are computed on safe integers and re-branded as `Kobo` after a check that they are not negative.

### Tests

- `circle.test.ts`: one example for each error code.
- `circle.property.test.ts`: properties P1 to P3 and P5 to P7.
- `circle.model.test.ts`: P4, a model-based test of random command sequences.
- `circle.purity.test.ts`: scans `circle.ts` for clock, `Math.random`, DOM, storage, `throw` and React imports.

## Storage and backup

All storage code lives in `src/storage`. It uses idb, `Result` and four domain functions (`createCircle`, `newLedger`, `recordContribution`, `recordPayout`). It does not change `src/domain`, and it has no React, clock or randomness. Ids come in as arguments. Nothing throws or rejects. Every fallible function returns `StorageResult<T>`, which is `Result<T, StorageErrorCode>`.

### Stores

`runStorage(work)` in `db.ts` is the only code that opens the database. On each call it checks that `indexedDB` exists, opens a connection, runs `work`, and closes the connection in `finally`. Nothing is cached.

- Database `candle-circle`, version 1.
- `circles`: key path `id`. Holds a `Circle`.
- `ledgers`: key path `circleId`. Holds a `Ledger`.

| Function | Behaviour |
| --- | --- |
| `saveCircle(circle)` | Queued. `put`, so saving again replaces. |
| `loadCircle(id)` | `NOT_FOUND` when absent. `STORAGE_FAILED` when the stored record fails the circle validator. |
| `listCircles()` | Returns `{ circles, skipped }`. A record that fails the validator is skipped and counted. |
| `deleteCircle(id)` | Queued. One transaction over both stores deletes the circle and its ledger. `NOT_FOUND` when the circle is absent, with nothing written. |
| `saveLedger(ledger)` | Queued. One transaction. `NOT_FOUND` when the circle is missing, with nothing written. |
| `loadLedger(circleId)` | Returns the stored ledger, or `newLedger(circleId)` when none is stored. |

`rebuildCircle` in `validate.ts` checks the shape of a raw record and runs it through `createCircle`. A domain error becomes `INVALID_BACKUP` with the domain code in the message. `listCircles` and `parseBackup` both use it. Stored ledgers are not replayed on load. Replay happens only on import.

### Error codes

| Code | Meaning |
| --- | --- |
| `STORAGE_UNAVAILABLE` | `indexedDB` is missing. |
| `STORAGE_FAILED` | Any other failure: a thrown or rejected idb call, an unreadable stored circle, or a restore the caller got wrong (wrong id counts, a `newCircleId` already stored). |
| `NOT_FOUND` | The circle to delete, or to save a ledger for, does not exist. |
| `INVALID_BACKUP` | The imported text is not a valid backup. |
| `UNSUPPORTED_VERSION` | `backupVersion` is above 1. |
| `FILE_TOO_LARGE` | The imported text is over 1,000,000 characters. |

Messages are plain language and avoid the word "ledger".

### Save queue

`enqueue` in `queue.ts` is one module-level promise chain. Each task runs after the one before it, in call order. A throw inside a task becomes `STORAGE_FAILED`, so the chain never rejects and the next task still runs. `saveCircle`, `saveLedger`, `deleteCircle` and `restoreBackup` use it. Reads do not. Two unawaited saves therefore finish in order, and the last ledger requested is the last one stored.

### Backup format

`exportBackup(circle, ledger)` is pure. It copies every field into new plain objects and arrays, so nothing is shared with the inputs. `backupToJson` is `JSON.stringify` with two-space indent.

```json
{
  "format": "candle-circle-backup",
  "backupVersion": 1,
  "circle": { "id", "name", "contributionKobo", "members": [{ "id", "name" }], "schemaVersion": 1 },
  "ledger": { "circleId", "contributions": [], "payouts": [] }
}
```

Amounts are integer kobo. Storage never adds, splits or rounds money.

### Import check order

`parseBackup(text)` returns at the first failure and never throws.

1. `text` is not a string: `INVALID_BACKUP`.
2. More than 1,000,000 characters (`text.length`, before parsing): `FILE_TOO_LARGE`.
3. Not valid JSON: `INVALID_BACKUP`.
4. Not an object (`null` and arrays included): `INVALID_BACKUP`.
5. An own key `__proto__`, `constructor` or `prototype` at any depth: `INVALID_BACKUP`. The scan uses an explicit stack, so deep nesting cannot overflow the call stack.
6. `format` is not `candle-circle-backup`: `INVALID_BACKUP`.
7. `backupVersion` is not a number: `INVALID_BACKUP`. Above 1: `UNSUPPORTED_VERSION`. Any other value except 1 (0, negative, fractions): `INVALID_BACKUP`.
8. Circle: `rebuildCircle`. Only known fields are read, so extra fields are dropped.
9. Ledger shape: `circleId` matches the circle, and `contributions` and `payouts` are arrays of objects with the right field types. Only known fields are copied.
10. Replay from `newLedger`. Before each contribution, every pending payout from an earlier round is replayed, then `recordContribution` runs. The remaining payouts follow the last contribution. A domain error is `INVALID_BACKUP` with the code in the message, so every money rule is checked again.
11. After each `recordPayout`, the recipient and amount the domain set must equal the values in the file. A difference is `INVALID_BACKUP`.

Replay cost grows with the square of the entry count. The size limit keeps it to roughly 12,000 entries.

### Restore rules

`restoreBackup(parsed, newCircleId, newIds)` stores a parsed backup as a new circle. The caller supplies `RestoreIds`: `memberIds`, `contributionIds` and `payoutIds`.

- It runs as one queued task and one `readwrite` transaction over both stores.
- The id counts must equal the member, contribution and payout counts. If not, it returns `STORAGE_FAILED`.
- The name is cut to 29 code points, trimmed, and given the suffix " (restored)", so it is at most 40 code points and always ends with the suffix.
- The circle gets `newCircleId` and the new member ids. Contribution and payout ids are replaced from `newIds`. Dates and amounts are kept. `ledger.circleId` becomes `newCircleId`.
- The ledger is replayed through the domain with the new ids. A domain error returns `STORAGE_FAILED`.
- The transaction does a `get` on `newCircleId`. If a circle exists, it returns `STORAGE_FAILED` and writes nothing. Otherwise it uses `add` for the circle and the ledger. No existing circle is overwritten, even by a second tab.

### Tests

- Example tests per file in `src/storage`: `db`, `circles`, `ledgers`, `queue`, `backup`, `restore` and `errorCodes`. `errorCodes.test.ts` has one case for each of the six codes and fails if a code is missing.
- `storage.property.test.ts`: P1 round trip, P2 `parseBackup` never throws, P3 tampering is rejected, P4 the last queued ledger wins, P5 restore adds one circle and changes no other.
- Each test starts with a fresh `fake-indexeddb` database from `useFreshDatabase()` in `src/test/storageHelpers.ts`.
- `src/test/storageArbitraries.ts` builds data only through `createCircle`, `newLedger`, `recordContribution` and `recordPayout`.
