import { describe, expect, it } from 'vitest';
import { createCircle, newLedger, recordContribution, type Circle, type Ledger } from '../domain/circle';
import { formatKobo, type Kobo } from '../domain/money';
import { seanceLayout } from './seanceLayout';
import { backupFileName } from './slug';
import { buildCircleSummary } from './summary';

function makeCircle(names: string[], contributionKobo = 500_000): Circle {
  const r = createCircle({
    id: 'c1',
    name: 'Ajo',
    contributionKobo,
    memberNames: names,
    memberIds: names.map((_, i) => `m${i}`),
  });
  if (!r.ok) throw new Error(r.error.code);
  return r.value;
}

function pay(circle: Circle, ledger: Ledger, memberIndex: number, amountKobo: number): Ledger {
  const r = recordContribution(circle, ledger, {
    id: `pay${ledger.contributions.length}`,
    roundIndex: 0,
    memberId: `m${memberIndex}`,
    amountKobo,
    paidAt: '2024-01-01T00:00:00.000Z',
  });
  if (!r.ok) throw new Error(r.error.code);
  return r.value;
}

describe('seanceLayout known points', () => {
  it('n = 2, size 100: top, then bottom', () => {
    const p = seanceLayout(2, 100);
    expect(p).toHaveLength(2);
    expect(p[0]!.x).toBeCloseTo(50, 6);
    expect(p[0]!.y).toBeCloseTo(12, 6);
    expect(p[1]!.x).toBeCloseTo(50, 6);
    expect(p[1]!.y).toBeCloseTo(88, 6);
  });

  it('n = 4, size 100: top, right, bottom, left (clockwise)', () => {
    const p = seanceLayout(4, 100);
    const expected = [
      [50, 12],
      [88, 50],
      [50, 88],
      [12, 50],
    ];
    expect(p).toHaveLength(4);
    expected.forEach(([x, y], i) => {
      expect(p[i]!.x).toBeCloseTo(x!, 6);
      expect(p[i]!.y).toBeCloseTo(y!, 6);
    });
  });

  it('returns [] for bad input', () => {
    expect(seanceLayout(0, 100)).toEqual([]);
    expect(seanceLayout(2.5, 100)).toEqual([]);
    expect(seanceLayout(3, 0)).toEqual([]);
  });
});

describe('buildCircleSummary', () => {
  it('writes the five lines for a part-paid round', () => {
    const circle = makeCircle(['Ada', 'Bola', 'Chi']);
    let ledger = newLedger(circle.id);
    ledger = pay(circle, ledger, 0, 500_000);
    ledger = pay(circle, ledger, 1, 100_000);
    const lines = buildCircleSummary(circle, ledger, 0).split('\n');
    expect(lines).toEqual([
      'Ajo, round 1 of 3',
      'Ada collects this round.',
      `In the pot: ${formatKobo(600_000 as Kobo)} of ${formatKobo(1_500_000 as Kobo)}`,
      'Paid: Ada',
      'Not paid yet: Bola, Chi',
    ]);
  });

  it('shows "nobody yet" when no one has paid', () => {
    const circle = makeCircle(['Ada', 'Bola']);
    const text = buildCircleSummary(circle, newLedger(circle.id), 0);
    expect(text).toContain('Paid: nobody yet');
    expect(text).toContain('Not paid yet: Ada, Bola');
  });

  it('shows "nobody, everyone has paid" when all are paid', () => {
    const circle = makeCircle(['Ada', 'Bola']);
    let ledger = newLedger(circle.id);
    ledger = pay(circle, ledger, 0, 500_000);
    ledger = pay(circle, ledger, 1, 500_000);
    const text = buildCircleSummary(circle, ledger, 0);
    expect(text).toContain('Paid: Ada, Bola');
    expect(text).toContain('Not paid yet: nobody, everyone has paid');
  });

  it('cuts a list of 11 names to 10 and " and 1 more"', () => {
    const names = Array.from({ length: 11 }, (_, i) => `Person${i + 1}`);
    const circle = makeCircle(names);
    const text = buildCircleSummary(circle, newLedger(circle.id), 0);
    const line = text.split('\n').find((l) => l.startsWith('Not paid yet: '))!;
    expect(line).toBe(`Not paid yet: ${names.slice(0, 10).join(', ')} and 1 more`);
    expect(line).not.toContain('Person11');
  });

  it('does not cut exactly 10 names', () => {
    const names = Array.from({ length: 10 }, (_, i) => `Person${i + 1}`);
    const circle = makeCircle(names);
    const text = buildCircleSummary(circle, newLedger(circle.id), 0);
    expect(text).not.toContain('more');
  });

  it('returns only the first line for a round that does not exist', () => {
    const circle = makeCircle(['Ada', 'Bola']);
    const text = buildCircleSummary(circle, newLedger(circle.id), 99);
    expect(text).toBe('Ajo, round 2 of 2');
  });
});

describe('backupFileName', () => {
  it('handles "Ada\'s Ajo"', () => {
    expect(backupFileName("Ada's Ajo")).toBe('candle-circle-ada-s-ajo-backup.json');
  });

  it('falls back to "circle" for an emoji-only name', () => {
    expect(backupFileName('🕯️🕯️')).toBe('candle-circle-circle-backup.json');
  });

  it('falls back to "circle" for an empty name', () => {
    expect(backupFileName('')).toBe('candle-circle-circle-backup.json');
  });
});
