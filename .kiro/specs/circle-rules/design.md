# Design: circle-rules

Everything lives in `src/domain/circle.ts`, built on `Result` (`result.ts`) and the Kobo helpers (`money.ts`). No clock, no randomness, no DOM, no storage, no React. Ids, timestamps and random numbers come in as arguments.

## Types

```ts
export type CircleErrorCode =
  | 'INVALID_NAME' | 'INVALID_AMOUNT' | 'TOO_FEW_MEMBERS' | 'TOO_MANY_MEMBERS'
  | 'DUPLICATE_MEMBER' | 'ID_COUNT_MISMATCH' | 'NOT_ENOUGH_RANDOMS' | 'UNKNOWN_MEMBER'
  | 'INVALID_ROUND' | 'FUTURE_ROUND' | 'ROUND_CLOSED' | 'OVERPAYMENT'
  | 'NOT_CURRENT_ROUND' | 'ROUND_NOT_FULL' | 'ALREADY_PAID_OUT' | 'DUPLICATE_ID'
  | 'CYCLE_COMPLETE';
export type CircleResult<T> = Result<T, CircleErrorCode>;

export interface Member { id: string; name: string }
export interface Circle { id: string; name: string; contributionKobo: Kobo; members: Member[]; schemaVersion: 1 }
export interface Contribution { id: string; roundIndex: number; memberId: string; amountKobo: Kobo; paidAt: string }
export interface Payout { id: string; roundIndex: number; recipientId: string; amountKobo: Kobo; paidAt: string }
export interface Ledger { circleId: string; contributions: Contribution[]; payouts: Payout[] }
```

All interfaces use `readonly` arrays in function parameters so the compiler also blocks mutation.

## Functions

| Function | Returns | Requirement |
| --- | --- | --- |
| `sanitiseName(raw: string)` | `string` (empty means invalid) | 1 |
| `createCircle(input)` | `CircleResult<Circle>` | 2 |
| `orderByDraw(members, randoms)` | `CircleResult<Member[]>` | 3 |
| `newLedger(circleId)` | `Ledger` | 4.1 |
| `currentRoundIndex(circle, ledger)` | `number \| null` | 4.2 |
| `cycleProgress(circle, ledger)` | `{ roundsPaidOut; totalRounds; complete }` | 4.3 |
| `recordContribution(circle, ledger, cmd)` | `CircleResult<Ledger>` | 5 |
| `recordPayout(circle, ledger, cmd)` | `CircleResult<Ledger>` | 6 |
| `roundSummary(circle, ledger, roundIndex)` | `CircleResult<RoundSummary>` | 7.1 |
| `behindMembers(circle, ledger)` | `Member[]` | 7.2 |
| `heldKobo(ledger)` | `CircleResult<Kobo>` | 7.3 |

Infallible functions return plain values. Every function that can fail returns `Result` (money rule 2). `roundSummary` and `heldKobo` can fail on bad input or a corrupt ledger, so they return `Result` even though the requirements show a bare shape.

`RoundSummary = { recipient: Member; expectedKobo: Kobo; collectedKobo: Kobo; remainingKobo: Kobo; members: { memberId; paidKobo; owedKobo; status: 'paid' | 'part' | 'unpaid' }[]; paidOut: boolean }`. `members` follows circle order. `owedKobo` = contribution minus `paidKobo`. `expectedKobo` is the pot. `remainingKobo` is pot minus collected.

The command inputs take `amountKobo: number`, because 5.2 needs a place to reject non-integers. The function checks it and brands it as `Kobo` on success.

## Money handling

- `contributionKobo` is checked with `Number.isSafeInteger`, then 1 to `MAX_KOBO`, then branded by `koboFromInt`.
- The pot is `mulKobo(contribution, members.length)`. It can be up to 30 x 1_000_000_000, which is above `MAX_KOBO`. `mulKobo` and `addKobo` check safe integers only, so they allow this. Do not run the pot through `koboFromInt`.
- Sums use `addKobo`. Differences are computed on the safe integers and re-branded after a `>= 0` check. If a ledger is corrupt and a difference is negative, return `INVALID_AMOUNT`.
- No float appears anywhere, including tests (money rule 1).

## Fixed check order

The requirements name the codes but not which wins when two apply. The order below is fixed so every test can name the one right code. Each step returns at the first failure.

**createCircle:** 1) contribution (`INVALID_AMOUNT`, including unsafe pot). 2) member count (`TOO_FEW_MEMBERS`, `TOO_MANY_MEMBERS`) counted on `memberNames`. 3) `ID_COUNT_MISMATCH`. 4) `DUPLICATE_ID`. 5) `INVALID_NAME` for the circle name, then each member name, in order. 6) `DUPLICATE_MEMBER`. Circle and member names use `sanitiseName`; the stored name is the sanitised one.

**orderByDraw:** 1) `NOT_ENOUGH_RANDOMS` when `randoms.length < members.length - 1`. 2) `INVALID_AMOUNT` when any supplied number is not finite or not in [0, 1). Extra numbers are checked but unused.

**recordContribution:** 1) `INVALID_AMOUNT` (amount). 2) `INVALID_ROUND` (not an integer, below 0, or above `members.length - 1`). 3) `CYCLE_COMPLETE`. 4) `FUTURE_ROUND` (`roundIndex > current`). 5) `ROUND_CLOSED` (round has a payout). 6) `UNKNOWN_MEMBER`. 7) `DUPLICATE_ID`. 8) `OVERPAYMENT`.

**recordPayout:** 1) `INVALID_ROUND`. 2) `CYCLE_COMPLETE`. 3) `ALREADY_PAID_OUT` (round has a payout). 4) `NOT_CURRENT_ROUND`. 5) `ROUND_NOT_FULL`. 6) `DUPLICATE_ID`.

Consequences of this order:
- 6.2 and 6.5 overlap. A second payout for round 0 while later rounds are open gives `ALREADY_PAID_OUT`. A second payout for the last round gives `CYCLE_COMPLETE`, because 6.2 says so.
- A replayed command with a used id says `DUPLICATE_ID` before it says `OVERPAYMENT`.
- Ids are unique across contributions and payouts together in one ledger.
- `INVALID_ROUND` in `recordPayout` and `roundSummary`, and `CYCLE_COMPLETE` ordering in step 2 above, are choices this design makes. Requirement 6 does not list `INVALID_ROUND`.

## Name sanitising

Steps in the order of 1.1: remove control and bidi characters, `normalize('NFC')`, replace `\s+` with one space, trim, take the first 40 code points with `Array.from(...).slice(0, 40).join('')`, then trim again. The last trim is needed: a cut that ends on a space would break idempotence (1.3). Tab and newline are controls, so they are removed, not turned into spaces. This follows 1.1 as written.

## Rounds and summaries

- `currentRoundIndex`: the lowest `i` in `0..members.length-1` with no payout whose `roundIndex` is `i`, else `null`.
- `cycleProgress`: `roundsPaidOut` counts distinct round indexes with a payout, `totalRounds = members.length`, `complete = roundsPaidOut === totalRounds`.
- `behindMembers`: when the cycle is complete, an empty list. Otherwise members whose status for the current round is not `paid`.
- `heldKobo`: sum of contributions minus sum of payouts.

## Immutability

Functions copy the arrays they change (`[...ledger.contributions, next]`). Inputs are never mutated. On error the original ledger object is untouched (5.8).

## Test plan

Files: `src/domain/circle.test.ts` (examples), `src/domain/circle.property.test.ts` (P1 to P3, P5 to P7), `src/domain/circle.model.test.ts` (P4), `src/domain/circle.purity.test.ts` (8.1 source scan). Shared helpers in `src/test/arbitraries.ts` and `src/test/freeze.ts`.

- Every property uses at least 100 runs (`numRuns: 100` or more) through one shared options object. fast-check prints the seed and the counterexample when a property fails, so a failure can be replayed with `{ seed, path }`.
- Arbitraries: unicode names (including combining marks, emoji, bidi and control characters, whitespace runs), empty names, very long names (over 40 code points), 2 to 30 members, and contributions across 1 to 1_000_000_000.
- **P1** sanitiseName is idempotent; output has no control or bidi characters and at most 40 code points.
- **P2** valid input: members in the given order, unique ids. Each invalid kind (one fault at a time) returns its matching code.
- **P3** `orderByDraw` returns a permutation and never mutates its input (also checked with frozen input).
- **P4** model-based. Commands are `contribute` and `payout` with arbitrary, often wrong, arguments. A small independent model predicts the outcome using the check order above. After each command: conservation, no member over contribution per round, each payout equals the pot and the round's collected amount, payouts <= members. A failed command returns the model's code and leaves the ledger deep-equal to before.
- **P5** full cycle: everyone pays in full each round and the payout is recorded. Each member is recipient once, `heldKobo` is 0, `cycleProgress.complete` is true, `currentRoundIndex` is `null`.
- **P6** any contribution that pushes a member over the contribution gives `OVERPAYMENT` and an unchanged ledger.
- **P7** deep-frozen inputs, each function called twice: deep-equal results, no throw.
- **8.1** a test reads `circle.ts` and fails if it finds `Date`, `Math.random`, `performance.now`, `document`, `window`, `localStorage`, `indexedDB`, `throw`, or imports from `react`.
- **Examples:** one test for each of the 17 error codes, written as a table so a missing code fails the test.

Per tech.md, a failing test is shown to the user before it is edited.

## Docs

`docs/ARCHITECTURE.md` gets a "Circle rules" section: the types, the check order, and the pot and conservation rules. `KIRO_NOTES.md` gets a new row at the end.
