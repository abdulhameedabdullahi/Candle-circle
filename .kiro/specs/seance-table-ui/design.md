# Design: seance-table-ui
Presentation layer only. Files go in `src/theme`, `src/components`, `src/domain-ui` and `src/App.tsx`. `src/domain` and `src/storage` are not changed. No new npm packages (React, Testing Library, user-event, jsdom, fast-check and fake-indexeddb are already installed). Steering applied: `product.md` (footer line), `tech.md` (layers, Result, 100+ runs, component test header), `money-rules.md` (kobo only, no NaN), `plain-language.md` (no "ledger" in any on-screen text), `design-candle.md` (state table, 44px, reduced motion).
## Layers
- `src/domain-ui`: pure helpers and the app state logic. No React. Ids, clock and randomness are never created here; they come in through `AppEnv`.
- `src/components`: React components and the SVG table.
- `src/theme`: `theme.css` (tokens only), `base.css` (layout, controls, focus ring, candle animation), `palette.test.ts`.
- `src/App.tsx`: owns the screen state, imports both CSS files, and builds the default `AppEnv` (the only place that calls `crypto` and `new Date()`).
## Theme (requirements 1)
- `theme.css` has one top-level `:root` block with `color-scheme: dark`, the six tokens, and two font tokens: `--font-body` (system sans stack) and `--font-heading` (system serif stack). No `@import`, no `url(` to another site.
- `base.css` uses only `var(--token)` colours. Rules for animation live inside `@keyframes` and an `@media (prefers-reduced-motion: reduce)` block that sets `animation: none`.
- Colour rules of use: `--wax` text on `--night` or `--surface`; `--flame` for rings, borders and focus outlines (ui, 3:1); `--night` text on `--flame` or `--ember` fills; `--ember` text only on `--night`; `--muted` for secondary text on `--night` or `--surface`.
- `palette.test.ts` parser: strip comments, walk the text tracking brace depth, collect declarations only from a block at depth 0 whose selector is exactly `:root`. A block that starts with `@` is skipped with everything nested inside it, so `:root` inside `@media` is ignored. Custom properties are read as `--name: value;`.
- The test asserts the six token values, `color-scheme: dark`, the nine pairs with their kind (text 4.5, ui 3), and the two `NOT_USED_FOR_TEXT` pairs (ember on surface, wax on ember). For those two it asserts the ratio is below 4.5 and that no rule in `base.css` uses them (a rule with `color: var(--ember)` and `background: var(--surface)`, or `color: var(--wax)` and `background: var(--ember)`). Contrast uses the WCAG relative luminance formula.
## Layout (requirements 2)
`seanceLayout(n: number, size: number): { x: number; y: number }[]`. `radius = 0.38 * size`. Point `i` has angle `-PI/2 + 2*PI*i/n` and is `(size/2 + radius*cos, size/2 + radius*sin)`. In screen coordinates y points down, so a growing angle runs clockwise and point 0 is at the top. For `n` that is not a whole number of at least 1, or a `size` that is not above 0, it returns an empty array. Pure, no clock.
## Candles and table (requirements 3)
- `SeanceTable` takes the circle, the round summary and the layout size (a `viewBox` of 400). It draws a table disc, the pot in the middle (`formatKobo(collected)` as SVG text for sighted users), one `Candle` per member at `seanceLayout(n, 400)`, and a halo ring (flame stroke) behind the recipient's candle. The whole `<svg>` has `aria-hidden="true"`, `focusable="false"` and no title.
- `Candle` state from `MemberRoundSummary.status`:
  - `paid`: tall wax body, flame with a steady glow (class `candle--paid`, a slow glow pulse).
  - `part`: shorter wax body, smaller flame that flickers slowly (class `candle--part`, a 3 s flicker).
  - `unpaid`: wax body with a dark wick and no flame (class `candle--unpaid`).
- The shapes differ (flame present and size, wick), so state is clear without motion or colour. Under `prefers-reduced-motion: reduce` every animation and transition is `none`.
- Candle size scales with `size / n` so 30 candles do not overlap.
## Screens and state (requirements 4)
- `App` holds `screen: 'list' | 'create' | 'circle'` plus the open circle, its ledger, the notice state and the save state. No router, no URL.
- A footer shows "Candle Circle keeps the record. It does not hold or move money." on every screen. It is the only on-screen place for that line, so the existing `App.test.tsx` keeps passing.
- `AppEnv` (injected into `App` through an optional prop, defaults built in `App.tsx`):
  - `newId(): string` (default `crypto.randomUUID`)
  - `now(): string` (default `new Date().toISOString()`)
  - `randoms(count): number[]` (default `crypto.getRandomValues` on a `Uint32Array`, each value divided by 2^32 so it is in [0, 1))
  - `download(fileName, text): void` and `share: ShareEnv` (requirement 9)
- List screen: `listCircles()` on mount. For each circle `loadLedger(id)` and `currentRoundIndex`. The row shows the name, "Round {n} of {total}" and "Open". When the cycle is complete, `n` is `total`. Empty list shows the empty text and "Start a circle". A skipped count above 0 shows nothing extra (out of scope).
- Create screen: three fields with the exact labels, "Draw the order" and "Light the circle". Member lines are split on newlines, trimmed, and blank lines are dropped. The amount goes through `parseNairaToKobo`; any parse error is shown as the INVALID_AMOUNT text. "Draw the order" builds members with `newId`, calls `orderByDraw(members, env.randoms(members.length))` and writes the drawn names back to the box in order. With fewer than 2 names it shows the TOO_FEW_MEMBERS text. "Light the circle" calls `createCircle` with `newId()` for the circle and each member, then `newLedger`, opens the circle, and saves.
- `messages.ts` in `src/domain-ui` holds one function `createErrorText(code)` and one `contributionErrorText(code, name, owedText)`. Any code not listed gives "Something went wrong. Nothing was lost. Tap Try again."
## Circle screen (requirements 5)
- `roundSummary(circle, ledger, current)` runs on every render of the circle screen. If it returns an error, the screen shows the "Something went wrong" text and the member list is hidden (the data cannot be trusted).
- Heading `h2`: "Round {n} of {total}: {recipient} collects", `n = current + 1`. Under it: "{collected} of {expected} in the pot" with `formatKobo`.
- `MemberList` is a `<ul>`. Each row: name, one text status ("Paid", "Part paid" or "Not paid yet"), and "Collects this round" for the recipient. Rows not paid have a button "Record payment for {name}".
- The note "Candle Circle only records. Hand the money over yourselves." sits under the list.
- When the cycle is complete (`currentRoundIndex` is null) the heading is replaced by "The circle is complete. Every candle has had its turn." (the same text as 7.3), the table shows the last round, and the record buttons are hidden.
## Record a payment (requirements 6)
- `RecordPaymentForm` opens under the member list for one member. The field label is "Amount paid (₦)". The prefill is the member's `owedKobo` as plain naira text with no symbol (`5000` or `1500.50`), built with integer division and modulo, never a float.
- Submit reads the field with `parseNairaToKobo`, then `recordContribution(circle, ledger, { id: newId(), roundIndex: current, memberId, amountKobo, paidAt: now() })`. A parse error is shown as INVALID_AMOUNT.
- Success: `owed` is recomputed from a new `roundSummary`. Zero owed gives "{name}'s candle is lit." Otherwise "{name} has paid part. {owed} to go." with `formatKobo`. The form closes and the new ledger is saved.
- Errors show inside the form, linked with `aria-describedby`, and also in the status area. OVERPAYMENT uses the member's owed amount before the attempt.
- Focus: opening sets `pendingFocus = 'form'`; closing sets `pendingFocus = 'opener'`. A `useEffect` on `pendingFocus` moves focus, then clears it. If the opener button is gone (the member is now paid), focus goes to the member list heading, which has `tabIndex={-1}`.
## Payout (requirements 7)
- `PayoutPanel`: when `remainingKobo` is not zero, "Waiting for {n} more candle(s)." where `n` is the count of members whose status is not "paid" ("candle" when 1). When the round is full, a button "Hand over the pot to {recipient}".
- The button calls `recordPayout(circle, ledger, { id: newId(), roundIndex: current, paidAt: now() })`. Success text is "Pot handed over to {recipient}. Next up: {next}." (`next` is `members[current + 1]`), or the complete text after the last round. Then the ledger is saved.
## Saving (requirements 8)
- `persist(circle, ledger)` in `src/domain-ui/saving.ts` calls `saveLedger(ledger)` (and `saveCircle(circle)` first when the circle has not been stored yet). It returns one of `'saved' | 'failed' | 'unavailable'`, mapped from the `StorageResult` error code (`STORAGE_UNAVAILABLE` is `'unavailable'`, any other error is `'failed'`).
- State is always updated first, then saved, so a failed save keeps the change on screen. Saves are not awaited by the UI; the storage queue keeps them in order.
- Status area: one `<div role="status">` that is always in the DOM, in the app shell. It holds up to two `<p>` lines: the action notice and the save notice. `saved` shows "Saved on this phone."; `failed` shows "Could not save. Your last change is still on screen. Tap Try again." and a "Try again" button beside the status area (outside it) that calls `persist` again with the latest state; `unavailable` shows the 8.3 text and the app keeps working in memory.
- Creating a circle while storage fails keeps the circle open in memory and uses the same failed state, so "Try again" saves the circle and then its ledger.
## Backup and share (requirements 9)
- `backupFileName(name): string` in `src/domain-ui/slug.ts`: `slugify` normalises with NFKD, removes combining marks, lower-cases, replaces every run of characters outside `a-z0-9` with one hyphen, trims hyphens, cuts to 40 characters, trims hyphens again, and falls back to `"circle"`. The file name is `candle-circle-${slug}-backup.json`.
- "Save a backup" (circle screen): `backupToJson(exportBackup(circle, ledger))`, then `env.download(fileName, text)`. The default download makes a `Blob`, an object URL and a temporary `<a download>` click, then revokes the URL.
- "Restore a backup" (list screen): a file input with that label. The text is read with `File.text()`, then `parseBackup`. On success, `restoreBackup(parsed, newId(), { memberIds, contributionIds, payoutIds })` with fresh ids from `newId` (counts taken from the parsed data), then the list is reloaded and the notice is "Restored as {name}." Errors use the 9.2 texts; any other error uses the 4.4 "Something went wrong" text.
- `buildCircleSummary(circle: Circle, ledger: Ledger, current: number): string` in `src/domain-ui/summary.ts`. `current` is the round index. It uses `roundSummary` and `formatKobo`. "Paid" lists members with status `paid`; "Not paid yet" lists members with status `part` or `unpaid` (the same set as `behindMembers`). A list over 10 names shows the first 10, then " and {n} more". If `roundSummary` returns an error, the function returns only the first line with a safe round number, so it never returns NaN, undefined or null. When the cycle is complete the screen passes the last round index. The text has no emoji and no "ledger".
- `ShareEnv`: `{ share?: (data: { text: string }) => Promise<void>; online: boolean; openUrl: (url: string) => void; copy?: (text: string) => Promise<void> }`. `deliverShare(text, env): Promise<ShareOutcome>` never throws (the body is in a try/catch around each step):
  1. `env.share` exists: await it. Success gives `{ kind: 'shared' }`. A rejection with `name === 'AbortError'` gives `{ kind: 'cancelled' }` and the UI shows nothing. Any other rejection falls to the next step.
  2. `env.online`: `openUrl('https://wa.me/?text=' + encodeURIComponent(text))`, `{ kind: 'opened' }`.
  3. `env.copy` exists and resolves: `{ kind: 'copied' }`, shown as "Copied. Paste it in WhatsApp."
  4. Otherwise `{ kind: 'manual' }`: the UI shows a read-only `<textarea>` holding the text, with "Could not share. Select the message below and copy it."
- The default `ShareEnv` is built in `App.tsx` from `navigator.share` (bound), `navigator.onLine`, `window.open(url, '_blank', 'noopener')` and `navigator.clipboard.writeText`.
## Accessibility (requirements 10)
- Buttons, inputs, textareas and file inputs have `min-height: 44px` and `min-width: 44px`. Every control has `:focus-visible { outline: 3px solid var(--flame); outline-offset: 2px }`.
- The one `role="status"` element carries all notices. Errors are also shown next to their field, but the field text is not a second live region.
- Every state has a text label. The halo is paired with "Collects this round". Candle shape differs by state.
- Layout is one column, readable at 320px. Headings are in order: `h1` app name, `h2` per screen.
## Tests
- Property tests in `src/domain-ui/*.property.test.ts`, using `PROPERTY_OPTIONS` (200 runs) and the generators in `src/test/storageArbitraries.ts`. Each has a `**Validates: Requirements X.Y**` comment.
  - `seanceLayout`: for n 2 to 30 and size 100 to 2000, the first point is at the top, points are on the radius, clockwise at equal angles, inside [0, size], and no two are closer than `2 * radius * sin(pi / n) - 0.001`.
  - `buildCircleSummary`: for any valid circle and ledger and any valid round index, no "NaN", "undefined" or "null", and the same input gives the same text.
  - `backupFileName`: for any string (including empty, emoji, long text) the slug is not empty and matches `^[a-z0-9-]+$`.
- Component tests: each file starts with `// @vitest-environment jsdom`, uses `useFreshDatabase()` from `src/test/storageHelpers.ts` and `userEvent`. They render `<App env={fakeEnv} />` with fixed ids, a fixed clock and fixed randoms. Save failure uses `vi.stubGlobal('indexedDB', ...)` with an `open` that throws; unavailable storage stubs `indexedDB` as `undefined`. `vi.unstubAllGlobals()` runs in `afterEach`.
  - Cases: create flow, every error string in 4.4 (one test each), record payment full, part and overpayment, payout (waiting, full, success, last round), save failure then retry, storage unavailable, restore errors (three codes plus the "other" text) and success, the four share fallbacks, backup download name.
- Failing tests are shown to the user before any edit.
