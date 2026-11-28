# Tasks: circle-rules

Three batches. Stop and commit between batches. Never edit a failing test without showing the failure first.

## Batch 1: types, names, createCircle, draw order

**STOP: commit anything uncommitted (including this spec) before starting Batch 1.**

- [~] 1. Add test helpers
  - Create `src/test/arbitraries.ts`: unicode, empty and very long names; 2 to 30 members with unique ids; contribution across 1 to 1_000_000_000.
  - Export one shared fast-check options object with `numRuns: 100` or more.
  - _Requirements: 1, 2, 3 (test plan)_

- [ ] 2. Define types and error codes in `src/domain/circle.ts`
  - `Member`, `Circle`, `Contribution`, `Payout`, `Ledger`, `CircleErrorCode`, `CircleResult<T>`.
  - _Requirements: 1 to 7 (types)_

- [ ] 3. Implement `sanitiseName`
  - Strip controls and bidi overrides, NFC, collapse whitespace, trim, cut to 40 code points, trim again.
  - _Requirements: 1.1, 1.2, 1.3_

- [ ] 4. Implement `createCircle`
  - Use the fixed check order from design.md. Pot via `mulKobo`.
  - Empty sanitised names return `INVALID_NAME`.
  - _Requirements: 2.1 to 2.6, 1.2_

- [ ] 5. Implement `orderByDraw`
  - Fisher-Yates using only the supplied numbers. Copy the input first.
  - _Requirements: 3.1, 3.2, 3.3_

- [ ] 6. Write property tests P1 to P3 in `src/domain/circle.property.test.ts`
  - P1 names, P2 createCircle, P3 orderByDraw.
  - _Requirements: 1.1, 1.3, 2.x, 3.x_

- [ ] 7. Check Batch 1
  - Run `npm run typecheck`
  - Run `npm test`
  - Run `npm run build`

## Batch 2: ledger, contributions, payouts, summaries

**STOP: commit Batch 1 before starting Batch 2.**

- [ ] 8. Implement ledger basics
  - `newLedger`, `currentRoundIndex`, `cycleProgress`.
  - _Requirements: 4.1, 4.2, 4.3_

- [ ] 9. Implement `recordContribution`
  - Fixed check order from design.md. Return a new ledger, never mutate.
  - _Requirements: 5.1 to 5.8_

- [ ] 10. Implement `recordPayout`
  - Recipient is `members[roundIndex]`, amount is the pot. Caller cannot set either.
  - _Requirements: 6.1 to 6.5_

- [ ] 11. Implement summaries
  - `roundSummary`, `behindMembers`, `heldKobo`.
  - _Requirements: 7.1, 7.2, 7.3_

- [ ] 12. Add `src/test/freeze.ts` (deep freeze) and a model for P4
  - Independent model of the ledger that predicts each command's outcome and error code.

- [ ] 13. Write P4 in `src/domain/circle.model.test.ts`
  - Random `contribute` and `payout` command sequences. Check the money rules after each command. Failed commands return the model's code and leave the ledger deep-equal.
  - _Requirements: 5.8, 6.x, money-rules 3 to 6_

- [ ] 14. Write P5, P6, P7 in `src/domain/circle.property.test.ts`
  - P5 full cycle, P6 overpayment, P7 frozen inputs and repeat calls.
  - _Requirements: 4, 5.6, 5.8, 6, 7, 8.1_

- [ ] 15. Add the purity source scan in `src/domain/circle.purity.test.ts`
  - Fail if `circle.ts` contains clock, `Math.random`, DOM, storage, `throw` or a React import.
  - _Requirements: 8.1_

- [ ] 16. Check Batch 2
  - Run `npm run typecheck`
  - Run `npm test`
  - Run `npm run build`

## Batch 3: error-code examples, docs, notes

**STOP: commit Batch 2 before starting Batch 3.**

- [ ] 17. Write one example test for every error code in `src/domain/circle.test.ts`
  - A table of all 17 codes. The test fails if a code in `CircleErrorCode` has no example.
  - _Requirements: 1.2, 2.2 to 2.5, 3.2, 5.2 to 5.7, 6.2, 6.3, 6.5_

- [ ] 18. Add a "Circle rules" section to `docs/ARCHITECTURE.md`
  - Types, check order, pot and conservation rules.
  - _Requirements: 9.1_

- [ ] 19. Final task: update `KIRO_NOTES.md`, then check
  - Add a row: what this spec found, any bug a property test caught (or "none"), and the credits this spec used (read from the Kiro usage panel).
  - _Requirements: 9.2_
  - Run `npm run typecheck`
  - Run `npm test`
  - Run `npm run build`
