# Tasks: seance-table-ui
Four batches. Stop and commit between batches. Never edit a failing test without showing the failure first. Do not change `src/domain` or `src/storage`. No new npm packages.
## Batch 1: theme, contrast test, layout, summary builder, property tests
**STOP: commit anything uncommitted (including this spec) before starting Batch 1.**
- [x] 1. Add the theme in `src/theme/theme.css` and `src/theme/base.css`
  - `theme.css`: one `:root` block with `color-scheme: dark`, the six tokens, `--font-body` and `--font-heading` (system stacks only).
  - `base.css`: page layout, 44px controls, focus ring, candle classes, and animations only inside `@keyframes` and a `prefers-reduced-motion` block that turns them off.
  - _Requirements: 1.1, 3.3, 10.1_
- [x] 2. Write the contrast test in `src/theme/palette.test.ts`
  - A parser that reads only top-level `:root` and skips at-rule contents, with its own example tests (a `:root` inside `@media` is ignored).
  - The six token values, `color-scheme: dark`, the nine contrast pairs, and the two `NOT_USED_FOR_TEXT` pairs (ember on surface, wax on ember) with a scan of `base.css` for their use.
  - _Requirements: 1.1, 1.2, 1.3, 1.4_
- [x] 3. Implement `seanceLayout` in `src/domain-ui/seanceLayout.ts`
  - Pure. Radius `0.38 * size`, centre `(size/2, size/2)`, first point at the top, clockwise, equal angles.
  - _Requirements: 2.1, 2.2_
- [x] 4. Implement the summary builder and file name in `src/domain-ui`
  - `summary.ts`: `buildCircleSummary(circle, ledger, current)` exactly as in design.md.
  - `slug.ts`: `backupFileName(name)` with the `circle` fallback.
  - _Requirements: 9.1, 9.3_
- [x] 5. Write example tests and property tests
  - Example tests: layout for n = 2 and n = 4 (known points), summary lines, the "and {n} more" cut at 11 names, empty paid and empty unpaid text, file name cases ("Ada's Ajo" and an emoji-only name).
  - `src/domain-ui/ui.property.test.ts`: layout (n 2 to 30, size 100 to 2000), summary (no NaN, undefined or null, deterministic), slug (never empty, only `[a-z0-9-]`). Use `PROPERTY_OPTIONS` and a `**Validates: Requirements X.Y**` comment on each.
  - _Requirements: 2.1, 2.2, 9.1, 9.3_
- [x] 6. Check Batch 1
  - Run `npm run typecheck`
  - Run `npm test`
  - Run `npm run build`
## Batch 2: list and create screens, storage wiring, save status
**STOP: commit Batch 1 before starting Batch 2.**
- [x] 7. Add the messages and saving helpers in `src/domain-ui`
  - `messages.ts`: `createErrorText` and `contributionErrorText` with the exact strings from 4.4 and 6.4.
  - `saving.ts`: `persist(circle, ledger, circleStored)` returning `'saved' | 'failed' | 'unavailable'`.
  - _Requirements: 4.4, 6.4, 8.1, 8.2, 8.3_
- [x] 8. Build the app shell in `src/App.tsx` and `src/components`
  - `AppEnv` with defaults (`crypto.randomUUID`, `new Date().toISOString()`, `crypto.getRandomValues`) and an optional `env` prop. Screen state `list | create | circle`. Import both CSS files.
  - `StatusArea` (one persistent `role="status"` with an action line and a save line, "Try again" button beside it) and `Footer` on every screen.
  - _Requirements: 4.1, 4.2, 4.3, 8.1, 8.2, 8.3, 10.1_
- [x] 9. Build the list and create screens
  - `CircleList`: empty text and "Start a circle"; rows with name, "Round {n} of {total}" and "Open".
  - `CreateCircleForm`: three labelled fields, "Draw the order" (`orderByDraw`), "Light the circle" (`createCircle`, `newLedger`, save), exact error texts.
  - _Requirements: 4.2, 4.3, 4.4_
- [x] 10. Write component tests for Batch 2
  - Empty list and footer, create flow, one test per error string in 4.4, "Draw the order" with fixed randoms, a saved circle shows in the list with "Open", "Saved on this phone.", save failure then "Try again", storage unavailable text and the session still works.
  - Update `src/App.test.tsx` only if the footer text moves (it should not).
  - _Requirements: 4.1 to 4.4, 8.1 to 8.3_
- [-] 11. Check Batch 2
  - Run `npm run typecheck`
  - Run `npm test`
  - Run `npm run build`
## Batch 3: circle screen, candles, record payment, payout
**STOP: commit Batch 2 before starting Batch 3.**
- [~] 12. Build the table in `src/components/SeanceTable.tsx` and `Candle.tsx`
  - SVG with `aria-hidden="true"`, candles from `seanceLayout`, pot text in the middle, halo ring behind the recipient. State classes `candle--paid`, `candle--part`, `candle--unpaid`.
  - _Requirements: 3.1, 3.2, 3.3, 3.4_
- [~] 13. Build the circle screen and member list
  - Heading "Round {n} of {total}: {recipient} collects", pot line with `formatKobo`, `MemberList` with text statuses, "Record payment for {name}" on rows not paid, the note under the list, the complete-cycle text.
  - _Requirements: 5.1, 5.2, 5.3, 5.4, 10.2_
- [~] 14. Build `RecordPaymentForm` with focus handling
  - Prefill from `owedKobo`, `parseNairaToKobo`, `recordContribution`, success and error texts, `pendingFocus` plus an effect for focus in and focus back.
  - _Requirements: 6.1, 6.2, 6.3, 6.4, 6.5_
- [~] 15. Build `PayoutPanel`
  - "Waiting for {n} more candle(s).", the "Hand over the pot to {recipient}" button, `recordPayout`, success and last-round texts, save after each change.
  - _Requirements: 7.1, 7.2, 7.3, 8.1_
- [~] 16. Write component tests for Batch 3
  - Candle class per status and the halo on the recipient, SVG is `aria-hidden`, record payment (full, part, overpayment), prefill value, focus in and focus back, payout (waiting with "candle" and "candles", button, success, last round), saved text after each change.
  - _Requirements: 3.1 to 3.4, 5.1 to 5.4, 6.1 to 6.5, 7.1 to 7.3_
- [~] 17. Check Batch 3
  - Run `npm run typecheck`
  - Run `npm test`
  - Run `npm run build`
## Batch 4: backup, share, about line, docs, notes
**STOP: commit Batch 3 before starting Batch 4.**
- [~] 18. Build backup download and restore
  - "Save a backup" with `env.download` and `backupFileName`. "Restore a backup" file input with `parseBackup`, `restoreBackup`, fresh ids from `newId`, the three error texts, the "other" text, and "Restored as {name}."
  - _Requirements: 9.1, 9.2_
- [~] 19. Build share in `src/domain-ui/share.ts` and the share panel
  - `ShareEnv`, `deliverShare` (share, then WhatsApp link if online, then clipboard, then read-only textarea), cancelled share shows nothing, never throws. "Share circle status" button, default environment built in `App.tsx`.
  - _Requirements: 9.3, 9.4_
- [~] 20. Write component tests for Batch 4
  - Download file name, restore errors (INVALID_BACKUP, UNSUPPORTED_VERSION, FILE_TOO_LARGE, other) and success, each of the four share paths and a cancelled share with a fake environment, `deliverShare` never throws when the environment functions throw.
  - The footer line shows on the list, create and circle screens.
  - _Requirements: 4.2, 9.1, 9.2, 9.4_
- [~] 21. Add a "UI" section to `docs/ARCHITECTURE.md`
  - Theme tokens and contrast rules, layout maths, candle states, screens and state, the injected environment, saving states, backup and share order, accessibility, and the tests.
  - _Requirements: 11.1_
- [~] 22. Final task: update `KIRO_NOTES.md`, then check
  - Add a row and a "seance-table-ui findings" section: what the spec found, any bug a test caught (or "none"), and the credits used. If credits cannot be read, write "NOT RECORDED" and say so.
  - Run `npm run typecheck`
  - Run `npm test`
  - Run `npm run build`
  - _Requirements: 11.2_
