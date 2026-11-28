# Contributing

1. Read `.kiro/steering/` first. The money rules are not optional.
2. Keep `src/domain` pure: no clock, no randomness, no DOM.
3. Money is integer kobo. Fallible functions return `Result`.
4. Add a test with every change. Property tests run at least 100 times.
5. Run `npm run typecheck`, `npm test` and `npm run build` before you open a pull request.
