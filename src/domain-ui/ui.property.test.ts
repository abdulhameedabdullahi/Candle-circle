import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { currentRoundIndex } from '../domain/circle';
import { PROPERTY_OPTIONS } from '../test/arbitraries';
import { circleAndLedgerArb } from '../test/storageArbitraries';
import { seanceLayout } from './seanceLayout';
import { backupFileName, slugify } from './slug';
import { buildCircleSummary } from './summary';

describe('seanceLayout properties', () => {
  it('top first, on the radius, clockwise, equal angles, inside the box, no overlap', () => {
    // **Validates: Requirements 2.1, 2.2**
    fc.assert(
      fc.property(fc.integer({ min: 2, max: 30 }), fc.integer({ min: 100, max: 2000 }), (n, size) => {
        const pts = seanceLayout(n, size);
        const radius = 0.38 * size;
        const c = size / 2;
        expect(pts).toHaveLength(n);
        expect(pts[0]!.x).toBeCloseTo(c, 6);
        expect(pts[0]!.y).toBeCloseTo(c - radius, 6);
        const step = (2 * Math.PI) / n;
        pts.forEach((p, i) => {
          expect(Math.hypot(p.x - c, p.y - c)).toBeCloseTo(radius, 6);
          expect(p.x).toBeGreaterThanOrEqual(0);
          expect(p.x).toBeLessThanOrEqual(size);
          expect(p.y).toBeGreaterThanOrEqual(0);
          expect(p.y).toBeLessThanOrEqual(size);
          // Clockwise on screen: angle from the top grows with i.
          // Compare direction vectors, which avoids the +-PI wrap.
          expect((p.x - c) / radius).toBeCloseTo(Math.sin(step * i), 6);
          expect((c - p.y) / radius).toBeCloseTo(Math.cos(step * i), 6);
        });
        const minGap = 2 * radius * Math.sin(Math.PI / n) - 0.001;
        for (let i = 0; i < n; i++) {
          for (let j = i + 1; j < n; j++) {
            expect(Math.hypot(pts[i]!.x - pts[j]!.x, pts[i]!.y - pts[j]!.y)).toBeGreaterThanOrEqual(minGap);
          }
        }
      }),
      PROPERTY_OPTIONS,
    );
  });
});

describe('buildCircleSummary properties', () => {
  it('has no NaN, undefined or null, and is deterministic', () => {
    // **Validates: Requirements 9.3**
    fc.assert(
      fc.property(circleAndLedgerArb(), fc.nat({ max: 1000 }), ({ circle, ledger }, pick) => {
        const total = circle.members.length;
        const current = currentRoundIndex(circle, ledger) ?? total - 1;
        const text = buildCircleSummary(circle, ledger, current);
        expect(text).not.toMatch(/NaN|undefined|null/);
        expect(buildCircleSummary(circle, ledger, current)).toBe(text);
        // Any valid round index, not only the current one.
        const any = pick % total;
        const other = buildCircleSummary(circle, ledger, any);
        expect(other).not.toMatch(/NaN|undefined|null/);
        expect(buildCircleSummary(circle, ledger, any)).toBe(other);
      }),
      PROPERTY_OPTIONS,
    );
  });
});

describe('slug properties', () => {
  it('is never empty and only holds a-z, 0-9 and hyphens', () => {
    // **Validates: Requirements 9.1**
    const nameArb = fc.oneof(
      fc.string({ maxLength: 120 }),
      fc.string({ unit: 'binary', maxLength: 120 }),
      fc.constantFrom('', '🕯️', "Ada's Ajo", '---', '   '),
    );
    fc.assert(
      fc.property(nameArb, (name) => {
        const slug = slugify(name);
        expect(slug.length).toBeGreaterThan(0);
        expect(slug).toMatch(/^[a-z0-9-]+$/);
        expect(backupFileName(name)).toMatch(/^candle-circle-[a-z0-9-]+-backup\.json$/);
      }),
      PROPERTY_OPTIONS,
    );
  });
});
