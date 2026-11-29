# Candle Circle

Candle Circle is an offline-first app for ajo / esusu rotating savings circles. Each member puts in a fixed amount every round, and members take turns receiving the whole pot. Everyone can see who has paid and whose turn it is.

**Candle Circle keeps the record. It does not hold or move money.**

## Who it is for

Organisers and members of small circles.

## Run it

```
npm install
npm run dev
```

Other scripts: `npm run build`, `npm test`, `npm run typecheck`.

## What it is
Candle Circle is a record for ajo / esusu circles. It shows who has paid this round, who is still behind, and whose turn it is to receive the pot. The data stays on your device and the app works without a connection.

## Features
- Create a circle: name it, set the contribution, add members and choose the payout order.
- Record payments: log full or part payments for each member in the current round.
- Hand over the pot: record the payout once the round is fully paid.
- Backup and restore: save a circle to a file and restore it later.
- Share status: send a plain-text summary of the circle to the group.
- Works offline: circles are stored on the device and the app can be installed.

Candle Circle keeps the record. It does not hold or move money.
