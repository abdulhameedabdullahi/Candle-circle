# Requirements: seance-table-ui
Scope: presentation layer only (`src/theme`, `src/components`, `src/domain-ui`, `src/App.tsx`). `src/domain` and `src/storage` are not changed. No new npm packages.
## Requirement 1: Theme
1.1 One dark theme only: set color-scheme: dark. Tokens in src/theme/theme.css: --night #1b1410, --surface #2a1f19, --wax #f3e6c9, --flame #ffb547, --ember #e2574c, --muted #b8a994. System font stacks only (a serif stack for headings).
1.2 A contrast test (src/theme/palette.test.ts) reads the CSS and checks these pairs: wax on night (text, min 4.5), wax on surface (text 4.5), flame on night (ui 3), flame on surface (ui 3), night on flame (text 4.5), ember on night (text 4.5), night on ember (text 4.5), muted on night (text 4.5), muted on surface (text 4.5).
1.3 Ember is never used as text on --surface (4.36:1 fails), and wax is never used as text on an ember fill (2.98:1 fails). The test lists both pairs as NOT_USED_FOR_TEXT.
1.4 The parser reads only top-level :root and ignores at-rule contents.
## Requirement 2: Layout
2.1 seanceLayout(n, size) is pure and returns n points { x, y } on a circle of radius 0.38 x size centred at (size/2, size/2). The first point is at the top and the others follow clockwise at equal angles.
2.2 Every point is inside [0, size]. No two points are closer than 2 x radius x sin(pi / n) minus 0.001.
## Requirement 3: Candles
3.1 The table is an SVG with one candle per member, the pot in the middle, and a golden halo ring behind the member who collects this round.
3.2 Candle state follows roundSummary status: "paid" is lit with a steady glow, "part" flickers slowly, "unpaid" is dark with a wick.
3.3 Flicker and glow animations are disabled under prefers-reduced-motion; the state is still clear without them.
3.4 The SVG is aria-hidden. All information and actions are in the member list (requirement 5).
## Requirement 4: Circles list and create
4.1 Screens are plain state (no router): list, create, circle.
4.2 Empty list text: "No circles yet. Light your first candle." with a button "Start a circle". Each circle row shows the name, "Round {n} of {total}" and a button "Open". A footer always shows: "Candle Circle keeps the record. It does not hold or move money."
4.3 The create form has: "Circle name", "Amount each person pays per round (₦)", "Members (one name per line)", a button "Draw the order" (shuffles the member order using crypto.getRandomValues in the UI layer and orderByDraw) and a button "Light the circle". Ids use crypto.randomUUID and timestamps use new Date().toISOString(), in the UI layer only.
4.4 Create errors show exactly: INVALID_NAME "Please type a name."; INVALID_AMOUNT "That amount looks spooky. Use digits only, like 5000."; TOO_FEW_MEMBERS "A circle needs at least 2 people."; TOO_MANY_MEMBERS "That is a big circle! Keep it to 30 people or fewer."; DUPLICATE_MEMBER "Two people share the same name. Add a letter to tell them apart."; any other error "Something went wrong. Nothing was lost. Tap Try again."
## Requirement 5: Circle screen
5.1 Heading: "Round {n} of {total}: {recipient} collects". Under it: "{collected} of {expected} in the pot" using formatKobo.
5.2 A member list under the table. Each row shows the name and one text status: "Paid", "Part paid", "Not paid yet", plus "Collects this round" for the recipient. Status is never colour alone.
5.3 Rows that are not paid have a button "Record payment for {name}".
5.4 Note under the list: "Candle Circle only records. Hand the money over yourselves."
## Requirement 6: Record a payment
6.1 A form with "Amount paid (₦)", prefilled with the amount the member still owes, a button "Light the candle" and a button "Not now".
6.2 The amount is read with parseNairaToKobo and applied with recordContribution.
6.3 Success (role="status", persistent element): paid in full "{name}'s candle is lit."; part paid "{name} has paid part. {owed} to go."
6.4 Errors: OVERPAYMENT "That is more than {name} owes this round. The most you can add is {owed}."; INVALID_AMOUNT as in 4.4; other errors as in 4.4.
6.5 Focus moves into the form when it opens and returns to the button that opened it when it closes (pendingFocus plus an effect).
## Requirement 7: Payout
7.1 While the round is not full show "Waiting for {n} more candle(s)." ("candle" when n is 1).
7.2 When the round is full show a button "Hand over the pot to {recipient}", applied with recordPayout.
7.3 Success: "Pot handed over to {recipient}. Next up: {next}." After the last round: "The circle is complete. Every candle has had its turn."
## Requirement 8: Saving
8.1 Every change goes through the domain functions, then saveLedger. After a successful save the status area shows "Saved on this phone."
8.2 If a save fails: "Could not save. Your last change is still on screen. Tap Try again." with a button "Try again" that saves again.
8.3 If storage is unavailable the app still works for the session and shows "Saving is switched off in this browser. Your changes will be lost when you close it."
## Requirement 9: Backup and share
9.1 "Save a backup" downloads a .json file named candle-circle-{slug}-backup.json. The slug is lower-case letters, digits and hyphens only, never empty ("circle" when nothing is left).
9.2 "Restore a backup" accepts a file. Errors: INVALID_BACKUP "That file does not look like a Candle Circle backup."; UNSUPPORTED_VERSION "That backup is from a newer version of the app."; FILE_TOO_LARGE "That file is too big to be a backup." Success: "Restored as {name}."
9.3 buildCircleSummary(circle, ledger, current) is pure and returns these lines joined with "\n": "{circleName}, round {n} of {total}"; "{recipient} collects this round."; "In the pot: {collected} of {expected}"; "Paid: {names}"; "Not paid yet: {names}". Names are joined with ", ", max 10 then " and {n} more"; an empty paid list is "nobody yet" and an empty unpaid list is "nobody, everyone has paid". No emoji. The text never contains NaN, undefined or null.
9.4 "Share circle status" delivers the text with this order: navigator.share if available; otherwise open https://wa.me/?text=<encoded> if online; otherwise copy to the clipboard ("Copied. Paste it in WhatsApp."); otherwise show it in a read-only textarea with "Could not share. Select the message below and copy it." A share cancelled by the user shows nothing. The delivery function takes an injected environment and never throws.
## Requirement 10: Accessibility
10.1 All controls are at least 44px; every control has a visible focus ring; one persistent role="status" element carries all notices.
10.2 No information is carried by colour alone.
## Requirement 11: Documentation
11.1 Add a "UI" section to docs/ARCHITECTURE.md.
11.2 The final task adds to KIRO_NOTES.md what this spec found and the credits used.
## Tests
Property tests (fast-check, at least 100 runs): seanceLayout satisfies 2.1 and 2.2 for n from 2 to 30 and any size from 100 to 2000; buildCircleSummary never contains NaN, undefined or null for any valid circle and ledger and is deterministic; the slug is never empty and only has allowed characters.
Component tests (per-file `// @vitest-environment jsdom`, with fake-indexeddb): create flow, every error string, record payment (full, part, overpayment), the payout flow, save failure and retry, backup restore errors, and the share fallbacks with a fake environment.
