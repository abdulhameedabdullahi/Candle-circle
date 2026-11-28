---
inclusion: always
---

# Money rules

1. Money is integer kobo, never a float, in code and in tests.
2. Every fallible money function returns Result.
3. A payout always equals the pot (contribution x number of members) and only when the round is fully collected.
4. Conservation: total contributed = total paid out + held.
5. A member never pays more than the round contribution.
6. In a full cycle each member receives exactly once.
7. Display whole naira without ".00"; never show NaN or undefined.
