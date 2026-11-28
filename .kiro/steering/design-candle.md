---
inclusion: fileMatch
fileMatchPattern: "src/{components,theme}/**"
---

# Design: candle circle

The concept is a candlelit seance table. Each member is a candle around a table. The pot sits in the middle.

| State | Candle | Text label |
| --- | --- | --- |
| Paid | lit | Paid |
| Part paid | flickering | Part paid |
| Not paid yet | dark | Not paid yet |
| Whose turn it is | golden halo | Collects this round |

## Palette seeds

All must pass contrast tests.

- night wood `#1b1410`
- wax `#f3e6c9`
- flame `#ffb547`
- ember `#e2574c`

## Rules

- No external fonts.
- Every state also has a text label, never colour alone.
- 44px touch targets.
- Animations stop under `prefers-reduced-motion`.
- Mischief with guidance: every message is gentle, a little playful, and says what to tap next.
