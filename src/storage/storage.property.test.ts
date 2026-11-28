import fc from 'fast-check';
import { IDBFactory } from 'fake-indexeddb';
import { describe, expect, it } from 'vitest';
import type { Ledger } from '../domain/circle';
import { PROPERTY_OPTIONS } from '../test/arbitraries';
import {
  backupObject,
  circleAndLedgerArb,
  circleWithContributionArb,
  circleWithPayoutArb,
  freshRestoreIds,
  otherCircleIdsArb,
} from '../test/storageArbitraries';
import { useFreshDatabase } from '../test/storageHelpers';
import { backupToJson, exportBackup, parseBackup } from './backup';
import { listCircles, saveCircle } from './circles';
import { loadLedger, saveLedger } from './ledgers';
import { restoreBackup } from './restore';

const DB_TIMEOUT = 120_000;

/** A brand new empty database, for each run inside one property. */
function resetDatabase(): void {
  (globalThis as unknown as { indexedDB: IDBFactory }).indexedDB = new IDBFactory();
}

function expectResult(r: unknown): void {
  expect(typeof r).toBe('object');
  expect(r).not.toBeNull();
  expect(typeof (r as { ok: unknown }).ok).toBe('boolean');
}

describe('storage properties', () => {
  useFreshDatabase();

  // **Validates: Requirements 5.1, 5.2, 6.1, 6.5**
  it('P1 round trip: export, to JSON, parse gives the same circle and ledger', () => {
    fc.assert(
      fc.property(circleAndLedgerArb(), ({ circle, ledger }) => {
        const r = parseBackup(backupToJson(exportBackup(circle, ledger)));
        expect(r.ok).toBe(true);
        if (r.ok) {
          expect(r.value.circle).toEqual(circle);
          expect(r.value.ledger).toEqual(ledger);
        }
      }),
      PROPERTY_OPTIONS,
    );
  });

  describe('P2 never throws', () => {
    // **Validates: Requirements 6.1, 6.2, 6.3, 6.4**
    it('any string', () => {
      fc.assert(
        fc.property(fc.string({ maxLength: 2000 }), (text) => {
          expectResult(parseBackup(text));
        }),
        PROPERTY_OPTIONS,
      );
    });

    // **Validates: Requirements 6.1, 6.3, 6.4**
    it('JSON-like text', () => {
      fc.assert(
        fc.property(
          fc.oneof(
            fc.json(),
            fc.object().map((o) => JSON.stringify(o)),
            fc.json().map((j) => `{"__proto__":${j}}`),
            fc
              .dictionary(fc.constantFrom('__proto__', 'constructor', 'prototype', 'format', 'circle'), fc.json().map((j) => JSON.parse(j) as unknown))
              .map((o) => JSON.stringify(o)),
          ),
          (text) => {
            expectResult(parseBackup(text));
          },
        ),
        PROPERTY_OPTIONS,
      );
    });

    // **Validates: Requirements 6.2**
    it('text over 1,000,000 characters', () => {
      fc.assert(
        fc.property(fc.integer({ min: 1_000_001, max: 1_000_050 }), fc.constantFrom(' ', 'a', '['), (n, ch) => {
          const r = parseBackup(ch.repeat(n));
          expectResult(r);
          if (!r.ok) expect(r.error.code).toBe('FILE_TOO_LARGE');
        }),
        { numRuns: 10 },
      );
    });

    // **Validates: Requirements 6.1, 6.3**
    it('about 100,000 levels of nesting', () => {
      const depth = 100_000;
      expectResult(parseBackup('['.repeat(depth) + ']'.repeat(depth)));
      expectResult(parseBackup('{"a":'.repeat(depth) + '1' + '}'.repeat(depth)));
      expectResult(parseBackup('['.repeat(depth)));
    });

    // **Validates: Requirements 6.4**
    it('"__proto__" keys are refused as INVALID_BACKUP', () => {
      fc.assert(
        fc.property(circleAndLedgerArb(), ({ circle, ledger }) => {
          const json = backupToJson(exportBackup(circle, ledger));
          const text = json.replace(/^\{/, '{"__proto__":{"x":1},');
          const r = parseBackup(text);
          expectResult(r);
          if (!r.ok) expect(r.error.code).toBe('INVALID_BACKUP');
          expect(r.ok).toBe(false);
        }),
        PROPERTY_OPTIONS,
      );
    });
  });

  describe('P3 tampering', () => {
    // **Validates: Requirements 6.5**
    it('an amount raised past the contribution is INVALID_BACKUP (OVERPAYMENT)', () => {
      fc.assert(
        fc.property(circleWithContributionArb(), fc.nat(), ({ circle, ledger }, pick) => {
          const obj = backupObject(circle, ledger);
          const target = obj.ledger.contributions[pick % obj.ledger.contributions.length]!;
          target.amountKobo = (circle.contributionKobo + 1) as typeof target.amountKobo;
          const r = parseBackup(JSON.stringify(obj));
          expect(r.ok).toBe(false);
          if (!r.ok) {
            expect(r.error.code).toBe('INVALID_BACKUP');
            expect(r.error.message).toContain('OVERPAYMENT');
          }
        }),
        PROPERTY_OPTIONS,
      );
    });

    // **Validates: Requirements 6.5**
    it('a changed memberId is INVALID_BACKUP (UNKNOWN_MEMBER)', () => {
      fc.assert(
        fc.property(circleWithContributionArb(), fc.nat(), ({ circle, ledger }, pick) => {
          const obj = backupObject(circle, ledger);
          const target = obj.ledger.contributions[pick % obj.ledger.contributions.length]!;
          target.memberId = 'not-a-member';
          const r = parseBackup(JSON.stringify(obj));
          expect(r.ok).toBe(false);
          if (!r.ok) {
            expect(r.error.code).toBe('INVALID_BACKUP');
            expect(r.error.message).toContain('UNKNOWN_MEMBER');
          }
        }),
        PROPERTY_OPTIONS,
      );
    });

    // **Validates: Requirements 6.5**
    it('a lowered amount in a round with a payout is INVALID_BACKUP (ROUND_NOT_FULL)', () => {
      fc.assert(
        fc.property(circleWithPayoutArb(), fc.nat(), ({ circle, ledger }, pick) => {
          const obj = backupObject(circle, ledger);
          expect(obj.ledger.payouts.length).toBeGreaterThan(0);
          const paidRounds = new Set(obj.ledger.payouts.map((p) => p.roundIndex));
          const candidates = obj.ledger.contributions.filter(
            (c) => paidRounds.has(c.roundIndex) && c.amountKobo >= 2,
          );
          fc.pre(candidates.length > 0);
          const target = candidates[pick % candidates.length]!;
          target.amountKobo = (target.amountKobo - 1) as typeof target.amountKobo;
          const r = parseBackup(JSON.stringify(obj));
          expect(r.ok).toBe(false);
          if (!r.ok) {
            expect(r.error.code).toBe('INVALID_BACKUP');
            expect(r.error.message).toContain('ROUND_NOT_FULL');
          }
        }),
        PROPERTY_OPTIONS,
      );
    });
  });

  // **Validates: Requirements 4.1, 4.2, 7.1**
  it(
    'P4 save queue: the last unawaited saveLedger is the one stored',
    async () => {
      await fc.assert(
        fc.asyncProperty(
          circleAndLedgerArb(),
          fc.array(fc.tuple(fc.nat(), fc.nat()), { minLength: 1, maxLength: 20 }),
          async ({ circle, ledger }, cuts) => {
            resetDatabase();
            expect((await saveCircle(circle)).ok).toBe(true);
            const ledgers: Ledger[] = cuts.map(([a, b]) => ({
              circleId: circle.id,
              contributions: ledger.contributions.slice(0, a % (ledger.contributions.length + 1)),
              payouts: ledger.payouts.slice(0, b % (ledger.payouts.length + 1)),
            }));
            const pending = ledgers.map((l) => saveLedger(l));
            const results = await Promise.all(pending);
            for (const r of results) expect(r.ok).toBe(true);
            const loaded = await loadLedger(circle.id);
            expect(loaded.ok).toBe(true);
            if (loaded.ok) expect(loaded.value).toEqual(ledgers[ledgers.length - 1]);
          },
        ),
        PROPERTY_OPTIONS,
      );
    },
    DB_TIMEOUT,
  );

  // **Validates: Requirements 6.6, 7.1**
  it(
    'P5 restore: existing circles unchanged, exactly one new circle, name ends with " (restored)"',
    async () => {
      await fc.assert(
        fc.asyncProperty(
          circleAndLedgerArb(),
          circleAndLedgerArb('template'),
          otherCircleIdsArb,
          async ({ circle, ledger }, template, otherIds) => {
            resetDatabase();
            for (const id of otherIds) {
              const c = { ...template.circle, id };
              const l: Ledger = { ...template.ledger, circleId: id };
              expect((await saveCircle(c)).ok).toBe(true);
              expect((await saveLedger(l)).ok).toBe(true);
            }
            const before = await listCircles();
            expect(before.ok).toBe(true);
            if (!before.ok) return;
            const ledgersBefore = await Promise.all(before.value.circles.map((c) => loadLedger(c.id)));

            const parsed = parseBackup(backupToJson(exportBackup(circle, ledger)));
            expect(parsed.ok).toBe(true);
            if (!parsed.ok) return;
            const restored = await restoreBackup(parsed.value, 'restored', freshRestoreIds(circle, ledger));
            expect(restored.ok).toBe(true);

            const after = await listCircles();
            expect(after.ok).toBe(true);
            if (!after.ok) return;
            expect(after.value.circles.length).toBe(before.value.circles.length + 1);
            for (const old of before.value.circles) {
              expect(after.value.circles.find((c) => c.id === old.id)).toEqual(old);
            }
            const ledgersAfter = await Promise.all(before.value.circles.map((c) => loadLedger(c.id)));
            expect(ledgersAfter).toEqual(ledgersBefore);
            const added = after.value.circles.filter((c) => !before.value.circles.some((o) => o.id === c.id));
            expect(added.length).toBe(1);
            expect(added[0]!.name.endsWith(' (restored)')).toBe(true);
          },
        ),
        PROPERTY_OPTIONS,
      );
    },
    DB_TIMEOUT,
  );
});
