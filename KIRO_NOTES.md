# Kiro notes

| Date | Spec or task | Credits used | Bugs found by property tests | Notes |
| --- | --- | --- | --- | --- |
| 2026 | Project scaffold | - | - | Setup only. Money and Result modules with tests. |
| 2026 | circle-rules (tasks 1 to 19) | NOT RECORDED. Read from the Kiro usage panel and fill in. | None in `circle.ts`. Property tests caught no implementation bug. They did expose two mistakes in the tests themselves (see below). | See "circle-rules findings". |
| 2026 | circle-storage (tasks 1 to 19) | NOT RECORDED. Read from the Kiro usage panel and fill in. | None recorded. No property-test failure was reported to the notes author. | See "circle-storage findings". |
| 2026 | seance-table-ui (tasks 1 to 22) | NOT RECORDED. Read from the Kiro usage panel and fill in. | None. One test expectation was wrong (see below). Flaky tests in circle-rules were seen, not caused by this spec. | See "seance-table-ui findings". |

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

## circle-storage findings

**Test helper.** idb under node needs more than indexedDB. useFreshDatabase in src/test/storageHelpers.ts installs a new IDBFactory per test and also sets the other fake-indexeddb classes as globals (IDBRequest, IDBOpenDBRequest, IDBDatabase, IDBTransaction, IDBObjectStore, IDBIndex, IDBCursor, IDBCursorWithValue, IDBKeyRange, IDBVersionChangeEvent). It restores or deletes them after each test and does not import ake-indexeddb/auto.

**Bugs found by property tests.** None recorded.

**Infrastructure failure.** One task failed once with a network error and succeeded on retry. It was not a code problem.

**Credits.** NOT RECORDED. They were not readable from the session. Read them from the Kiro usage panel and fill in.

**Checks.** Results of typecheck, test and build for task 19 are listed in the task report.

## seance-table-ui findings

What happened, including failures.

**Bugs found by tests.** None in the UI code. One test was wrong (task 20). A restore-success test expected "Restored as Ada Ajo." The app shows "Restored as Ada Ajo (restored)." because storage adds " (restored)" to the name. The component was right, so the test expectation was changed.

**Differences between design and build.**
- On the circle screen, the round heading and "Members" are h3. The circle name is h2.
- The candle scale is `(400/n)/40`, clamped between 0.3 and 1.2.

**Flaky tests that were already there.** Both are in `src/domain/circle.property.test.ts`. Neither was edited. We were told to proceed.
- P5 (full cycle) can time out at 5000ms when tests run in parallel.
- P7: the generator once built DUPLICATE_MEMBER.

**Credits.** NOT RECORDED. They were not readable from the session. Read them from the Kiro usage panel and fill in.

**Checks.** See the results in the task 22 report.
