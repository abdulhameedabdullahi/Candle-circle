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
