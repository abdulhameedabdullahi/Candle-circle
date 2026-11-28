---
inclusion: always
---

# Tech

## Stack

Vite, React, TypeScript (strict, plus noUncheckedIndexedAccess), Vitest, fast-check, fake-indexeddb, idb, Testing Library (react, jest-dom, user-event), jsdom, vite-plugin-pwa.

## Layers

- `src/domain`: pure. No clock, no randomness, no DOM. Ids, timestamps and random numbers are passed in.
- `src/storage`: IndexedDB through idb.
- `src/domain-ui`: connects domain data to the screen.
- `src/components`, `src/theme`: UI and look.
- `src/pwa`: offline and install setup.

## Rules

- Every fallible function returns `Result`.
- Property tests run at least 100 times.
- Never edit a failing test without showing me the failure first.
- Component tests start with `// @vitest-environment jsdom` and use `src/test/setup.ts`.
