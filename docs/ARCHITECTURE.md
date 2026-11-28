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
