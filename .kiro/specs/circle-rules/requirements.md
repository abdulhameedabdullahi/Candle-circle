# Requirements: circle-rules

Scope: domain layer only (`src/domain/circle.ts`). No UI, no storage, no React.

## Context (types and error codes)

These are given by the brief. They are not acceptance criteria.

```ts
Member       { id: string; name: string }
Circle       { id; name; contributionKobo: Kobo; members: Member[]  // array order IS the payout order
               schemaVersion: 1 }
Contribution { id; roundIndex: number; memberId; amountKobo: Kobo; paidAt: string }
Payout       { id; roundIndex; recipientId; amountKobo: Kobo; paidAt: string }
Ledger       { circleId: string; contributions: Contribution[]; payouts: Payout[] }
```

- `roundIndex` is 0-based. The recipient of round i is `members[i]`.
- `paidAt` is an ISO string passed in by the caller.
- Error codes are one union: INVALID_NAME, INVALID_AMOUNT, TOO_FEW_MEMBERS, TOO_MANY_MEMBERS, DUPLICATE_MEMBER, ID_COUNT_MISMATCH, NOT_ENOUGH_RANDOMS, UNKNOWN_MEMBER, INVALID_ROUND, FUTURE_ROUND, ROUND_CLOSED, OVERPAYMENT, NOT_CURRENT_ROUND, ROUND_NOT_FULL, ALREADY_PAID_OUT, DUPLICATE_ID, CYCLE_COMPLETE.

## Requirement 1: Names

1.1 sanitiseName(raw) strips control characters (U+0000-U+001F, U+007F) and bidirectional overrides (U+202A-U+202E, U+2066-U+2069), normalises to NFC, collapses whitespace to single spaces, trims, and cuts to at most 40 code points (count with Array.from).

1.2 An empty result is INVALID_NAME.

1.3 sanitiseName is idempotent.

## Requirement 2: createCircle

2.1 createCircle({ id, name, contributionKobo, memberNames, memberIds }) is pure and returns Result<Circle>.

2.2 contributionKobo must be a safe integer from 1 to 1_000_000_000, else INVALID_AMOUNT. The pot (contribution x member count) must also be a safe integer.

2.3 There must be 2 to 30 members: fewer is TOO_FEW_MEMBERS, more is TOO_MANY_MEMBERS.

2.4 memberIds must have the same length as memberNames, else ID_COUNT_MISMATCH; ids must be unique, else DUPLICATE_ID.

2.5 Duplicate member names are rejected as DUPLICATE_MEMBER, compared after sanitising and lower-casing.

2.6 Member order equals the order given.

## Requirement 3: Draw order

3.1 orderByDraw(members, randoms) is pure and returns Result<Member[]>. It performs a Fisher-Yates shuffle using only the supplied numbers, each in [0, 1).

3.2 It needs at least members.length - 1 numbers, else NOT_ENOUGH_RANDOMS. Any number outside [0, 1) is INVALID_AMOUNT.

3.3 The result is always a permutation of the input (same members, same length). The input is never mutated.

## Requirement 4: Rounds

4.1 newLedger(circleId) returns an empty Ledger.

4.2 currentRoundIndex(circle, ledger) returns the lowest roundIndex that has no payout, or null when every round has been paid out.

4.3 cycleProgress returns { roundsPaidOut, totalRounds, complete }.

## Requirement 5: recordContribution

5.1 recordContribution(circle, ledger, { id, roundIndex, memberId, amountKobo, paidAt }) is pure and returns Result<Ledger>. It returns a new ledger and never mutates its inputs.

5.2 amountKobo must be a safe integer >= 1, else INVALID_AMOUNT.

5.3 roundIndex must be an integer from 0 to members.length - 1, else INVALID_ROUND. It must be <= currentRoundIndex, else FUTURE_ROUND. If the cycle is complete the error is CYCLE_COMPLETE.

5.4 If that round already has a payout the error is ROUND_CLOSED.

5.5 memberId must exist, else UNKNOWN_MEMBER.

5.6 The member's total for that round plus amountKobo must not exceed contributionKobo, else OVERPAYMENT.

5.7 A repeated contribution id is DUPLICATE_ID.

5.8 On any error the ledger is unchanged.

## Requirement 6: recordPayout

6.1 recordPayout(circle, ledger, { id, roundIndex, paidAt }) returns Result<Ledger> without mutating its inputs.

6.2 roundIndex must equal currentRoundIndex, else NOT_CURRENT_ROUND (CYCLE_COMPLETE when the cycle is complete).

6.3 The collected amount for the round must equal the pot, else ROUND_NOT_FULL.

6.4 The recipient is members[roundIndex]; amountKobo is the pot. The caller cannot choose either.

6.5 A second payout for a round is ALREADY_PAID_OUT. A repeated id is DUPLICATE_ID.

## Requirement 7: Summaries

7.1 roundSummary(circle, ledger, roundIndex) returns { recipient, expectedKobo, collectedKobo, remainingKobo, members: [{ memberId, paidKobo, owedKobo, status }], paidOut }. status is "paid" when paidKobo equals the contribution, "part" when it is above 0 and below it, otherwise "unpaid".

7.2 behindMembers(circle, ledger) lists the members whose status for the current round is not "paid".

7.3 heldKobo(ledger) equals total contributed minus total paid out.

## Requirement 8: Purity

8.1 Nothing in src/domain/circle.ts reads the clock, uses Math.random, touches the DOM or storage, or throws for an expected failure.

## Requirement 9: Documentation

9.1 Add a "Circle rules" section to docs/ARCHITECTURE.md.

9.2 The final task adds to KIRO_NOTES.md what this spec found, any bug a property test caught, and the credits this spec used.
