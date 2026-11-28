# Kiro notes

| Date | Spec or task | Credits used | Bugs found by property tests | Notes |
| --- | --- | --- | --- | --- |
| 2026 | Project scaffold | - | - | Setup only. Money and Result modules with tests. |
| 2026 | circle-rules (tasks 1 to 19) | NOT RECORDED. Read from the Kiro usage panel and fill in. | None in `circle.ts`. Property tests caught no implementation bug. They did expose two mistakes in the tests themselves (see below). | See "circle-rules findings". |

## circle-rules findings

What happened, including failures.

**Test mistakes (task 6).** Both were errors in the tests, not in the code.
- A test expected U+200E (LRM) to be stripped by `sanitiseName`. Requirement 1.1 strips controls and bidi overrides only, so LRM survives. The expectation was wrong.
- A test assumed uppercasing keeps string length. `ß` uppercases to `SS`, so the length changed. The expectation was wrong.

**Generator mistake.** `emptyNameArb` in `src/test/arbitraries.ts` contains `"\u200e\u202e"`. U+202E is a bidi override and is stripped, but U+200E (LRM) is not. That string does not sanitise to empty, so it is not a valid "empty after sanitising" example. The generator needs correcting.

**Behaviour per 1.1.** LRM (U+200E), RLM (U+200F) and U+2060 (word joiner) survive `sanitiseName`. This follows requirement 1.1 as written. Decide whether 1.1 should be widened to strip them.

**Gaps in verification.**
- P4 sequence coverage was not measured. We do not know how often generated command sequences reach deep states such as a full round, a completed cycle, or each error code.
- The purity source scan (task 15) was never proven to fail. No deliberate violation (for example `Math.random` in `circle.ts`) was added to show the scan catches it.
- Properties P1 to P7 have no `**Validates: Requirements X.Y**` annotations, which the testing guidelines require.

**Checks.** Results of typecheck, test and build for task 19 are listed in the task report.
