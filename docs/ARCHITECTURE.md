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

## UI

The screen is a candlelit table. Each member is a candle, and the pot sits in the middle. The UI changes nothing in `src/domain` or `src/storage`. It calls them and shows the result.

- `src/theme`: `theme.css` (tokens), `base.css` (layout, controls, candles), `palette.test.ts`.
- `src/domain-ui`: pure helpers with no React: `seanceLayout`, `messages`, `saving`, `share`, `slug`, `summary`.
- `src/components`: `SeanceTable`, `Candle`, `CircleScreen`, `MemberList`, `RecordPaymentForm`, `PayoutPanel`, `CircleList`, `CreateCircleForm`, `StatusArea`, `Footer`.
- `src/App.tsx`: owns the screen state, imports both CSS files, and builds the default environment.

### Theme tokens and contrast rules

`theme.css` has one top-level `:root` block. It sets `color-scheme: dark`, six colours and two font stacks. Fonts are system fonts only. There is no `@import` and no outside URL.

| Token | Value |
| --- | --- |
| `--night` | `#1b1410` |
| `--surface` | `#2a1f19` |
| `--wax` | `#f3e6c9` |
| `--flame` | `#ffb547` |
| `--ember` | `#e2574c` |
| `--muted` | `#b8a994` |

`base.css` uses colours only through `var(--token)`. Rules of use:

- `--wax` text on `--night` or `--surface`.
- `--flame` for rings, borders, fills and the focus outline (3:1).
- `--night` text on `--flame` fills (buttons).
- `--ember` text only on `--night` (the `.error` rule).
- `--muted` for secondary text on `--night` or `--surface`.

Two pairs fail 4.5:1 and are never used as text: ember on surface, and wax on ember. `palette.test.ts` checks that the ratio is below 4.5 and that no rule in `base.css` sets that colour pair.

### Layout maths

`seanceLayout(n, size)` in `src/domain-ui/seanceLayout.ts` returns `n` points on a circle of radius `0.38 * size`, centred at `(size / 2, size / 2)`. Point `i` has angle `-PI/2 + 2*PI*i/n`. Point 0 is at the top. Because y points down on screen, the points run clockwise. It returns `[]` when `n` is not a whole number of at least 1, or when `size` is not a finite number above 0. It reads no clock and no randomness.

`SeanceTable` draws on a 400 by 400 `viewBox`. The candle scale is `(400 / n) / 40`, kept between 0.3 and 1.2, so 30 candles do not overlap.

### Candle states

`Candle` picks its look from the member's status in `roundSummary`. The shape differs, so the state is clear without colour or motion. The same state is always written in the member list too.

| Status | Shape | Class | Motion | Text label |
| --- | --- | --- | --- | --- |
| `paid` | tall body, full flame with a glow | `candle--paid` | slow glow, 4 s | Paid |
| `part` | shorter body, small flame (60% size) | `candle--part` | slow flicker, 3 s | Part paid |
| `unpaid` | wax in `--muted`, wick, no flame | `candle--unpaid` | none | Not paid yet |

The person who collects this round gets a golden halo ring behind their candle, and the text "Collects this round" in the list. The motion rules sit in `@media (prefers-reduced-motion: no-preference)`. Under `reduce`, every animation and transition is set to `none`.

### Screens and state

`App` holds `screen` (`'list'`, `'create'` or `'circle'`), the open circle and its ledger, a `stored` flag, the notice text and the save status. There is no router and no URL. `openRef` mirrors the open circle, so async saves and "Try again" always read the latest state.

- List: loads circles on mount. Each row shows the name, "Round n of total" and "Open". It also has the "Restore a backup" file input.
- Create: three fields, "Draw the order" and "Light the circle". Names are split on lines, trimmed, and blank lines are dropped. The amount goes through `parseNairaToKobo`. Domain error codes become text through `createErrorText`.
- Circle: `roundSummary` runs on every render. The heading reads "Round n of total: name collects". Under it are the pot line, the table, the member list, the payout panel and the record form. If `roundSummary` fails, only the "Something went wrong" text shows. When every round is paid out, the heading becomes "The circle is complete. Every candle has had its turn." and the record and payout buttons are hidden.
- `Footer` shows "Candle Circle keeps the record. It does not hold or move money." on every screen. It is the only place that line appears.

Every change updates state first and then saves. A failed save keeps the change on screen.

### The injected environment

`AppEnv` is an optional prop on `App`. Nothing in `src/domain-ui` or the components makes an id, reads the clock or draws a random number.

| Member | Default |
| --- | --- |
| `newId()` | `crypto.randomUUID()` |
| `now()` | `new Date().toISOString()` |
| `randoms(count)` | `crypto.getRandomValues` on a `Uint32Array`, each value divided by 2^32, so in [0, 1) |
| `download(fileName, text)` | Blob, object URL and a temporary `<a download>` click, then the URL is revoked |
| `share` (`ShareEnv`) | built from `navigator.share`, `navigator.onLine`, `window.open(url, '_blank', 'noopener')` and `navigator.clipboard.writeText` |

`App.tsx` is the only file that calls `crypto` and `new Date()`. Tests pass a fake env with fixed ids, a fixed clock and fixed randoms.

### Saving states

`persist(circle, ledger, circleStored)` in `saving.ts` saves the circle first when it is not stored yet, then the ledger. It never throws and returns one of three values.

| Status | Cause | Text |
| --- | --- | --- |
| `saved` | both writes worked | "Saved on this phone." |
| `failed` | any error except `STORAGE_UNAVAILABLE` | "Could not save. Your last change is still on screen. Tap Try again." and a "Try again" button |
| `unavailable` | `STORAGE_UNAVAILABLE` | "Saving is switched off in this browser. Your changes will be lost when you close it." |

`StatusArea` is one `role="status"` element that is always in the DOM. It holds an action line and a save line. The "Try again" button sits beside it, not inside it. In the `unavailable` state the app keeps working in memory. A new circle that failed to save stays open, and "Try again" saves the circle and then its ledger. The storage queue keeps saves in order, so the UI does not wait for them.

### Backup and share order

Backup file name: `backupFileName(name)` makes a slug (NFKD, combining marks removed, lower case, runs of other characters become one hyphen, trimmed, cut to 40, `circle` when empty). The file is `candle-circle-<slug>-backup.json`. "Save a backup" runs `exportBackup`, then `backupToJson`, then `env.download`.

Restore: read the file text, `parseBackup`, then `restoreBackup` with fresh ids from `newId`. The list reloads and the notice says "Restored as <name>." The error codes `INVALID_BACKUP`, `UNSUPPORTED_VERSION` and `FILE_TOO_LARGE` have their own text. Any other error gives the generic "Something went wrong" text.

Share: `buildCircleSummary(circle, ledger, current)` writes five plain lines: name and round, who collects, the pot, who has paid and who has not paid yet (10 names at most, then "and n more"). If the round cannot be summarised it returns only the first line. `deliverShare(text, env)` never throws and tries these steps in order. A step that throws or rejects falls to the next one.

1. `env.share`. Success gives `shared`. A rejection named `AbortError` gives `cancelled`, and nothing is shown.
2. If `env.online`, open `https://wa.me/?text=` plus the encoded text. Result `opened`.
3. `env.copy`. Result `copied`, shown as "Copied. Paste it in WhatsApp."
4. Otherwise `manual`: a read-only text box holds the message, with "Could not share. Select the message below and copy it."

### Accessibility

- Buttons, inputs, textareas and selects have `min-height` and `min-width` of 44px.
- Every control has a `:focus-visible` outline of 3px in `--flame`.
- State is never colour alone. Each state has a text label, and candle shapes differ.
- The table SVG is `aria-hidden="true"` and `focusable="false"`. All facts and actions are in the list.
- One live region carries the notices. Field errors are linked with `aria-describedby`.
- Focus: opening the payment form moves focus to its field. Closing it returns focus to the button that opened it. If that button is gone because the member is now paid, focus goes to the "Members" heading, which has `tabIndex={-1}`.
- One column, readable at 320px. Headings run `h1` (app name), `h2` (screen), `h3` (sections of the circle screen).
- No screen text uses the word "ledger".

### Tests

- `src/theme/palette.test.ts`: token values, the nine contrast pairs (text 4.5, ui 3), the two pairs never used as text, and the `:root` parser itself.
- `src/domain-ui/ui.test.ts`: known layout points, `buildCircleSummary` cases and `backupFileName` cases.
- `src/domain-ui/ui.property.test.ts`: layout (top first, on the radius, clockwise, equal angles, inside the box, no overlap), summary (no NaN, undefined or null, same input gives same text) and slug (never empty, only `a-z`, `0-9` and hyphens). They use `PROPERTY_OPTIONS` from `src/test/arbitraries.ts`, which is 200 runs.
- `src/domain-ui/messages.test.ts` and `saving.test.ts`: error texts and the three save statuses.
- Component tests start with `// @vitest-environment jsdom`: `src/App.test.tsx` (the footer line), `CircleScreen.test.tsx`, and `batch2.test.tsx` to `batch4.test.tsx`. They render `<App env={fakeEnv} />` and use `useFreshDatabase()` from `src/test/storageHelpers.ts` and `userEvent`.
  - `batch2`: list, create, each create error, save failure and retry, storage unavailable.
  - `batch3`: candles and halo, the circle screen, full, part and over payments, focus, payout.
  - `batch4`: footer on every screen, backup download, restore errors and success, the four share fallbacks, and `deliverShare` never throwing.
- A save failure is tested by stubbing `indexedDB` with an `open` that throws. Unavailable storage is tested by stubbing it as `undefined`. Stubs are removed after each test.
