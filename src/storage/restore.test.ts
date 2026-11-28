import { describe, expect, it } from 'vitest';
import { createCircle, newLedger, recordContribution, recordPayout } from '../domain/circle';
import type { Circle, Ledger } from '../domain/circle';
import { useFreshDatabase } from '../test/storageHelpers';
import type { ParsedBackup } from './backup';
import { listCircles, loadCircle } from './circles';
import { loadLedger } from './ledgers';
import { restoreBackup } from './restore';

function makeParsed(name = 'Family'): ParsedBackup {
  const built = createCircle({
    id: 'old',
    name,
    contributionKobo: 100,
    memberNames: ['Ada', 'Bola'],
    memberIds: ['m1', 'm2'],
  });
  if (!built.ok) throw new Error(built.error.message);
  const circle: Circle = built.value;
  let ledger: Ledger = newLedger('old');
  const steps = [
    (l: Ledger) => recordContribution(circle, l, { id: 'k1', roundIndex: 0, memberId: 'm1', amountKobo: 100, paidAt: 'a' }),
    (l: Ledger) => recordContribution(circle, l, { id: 'k2', roundIndex: 0, memberId: 'm2', amountKobo: 100, paidAt: 'b' }),
    (l: Ledger) => recordPayout(circle, l, { id: 'p1', roundIndex: 0, paidAt: 'c' }),
  ];
  for (const step of steps) {
    const r = step(ledger);
    if (!r.ok) throw new Error(r.error.message);
    ledger = r.value;
  }
  return { circle, ledger };
}

const IDS = { memberIds: ['n1', 'n2'], contributionIds: ['nk1', 'nk2'], payoutIds: ['np1'] };

describe('restoreBackup', () => {
  useFreshDatabase();

  it('creates a new circle with new ids and the restored ledger (6.1)', async () => {
    const parsed = makeParsed();
    const r = await restoreBackup(parsed, 'new', IDS);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.circle.id).toBe('new');
    expect(r.value.circle.members.map((m) => m.id)).toEqual(['n1', 'n2']);
    expect(r.value.circle.members.map((m) => m.name)).toEqual(['Ada', 'Bola']);
    expect(r.value.ledger.circleId).toBe('new');
    expect(r.value.ledger.contributions.map((c) => c.id)).toEqual(['nk1', 'nk2']);
    expect(r.value.ledger.contributions.map((c) => c.memberId)).toEqual(['n1', 'n2']);
    expect(r.value.ledger.payouts.map((p) => p.id)).toEqual(['np1']);
    expect(r.value.ledger.payouts[0]!.recipientId).toBe('n1');

    expect(await loadCircle('new')).toEqual({ ok: true, value: r.value.circle });
    expect(await loadLedger('new')).toEqual({ ok: true, value: r.value.ledger });
  });

  it('adds the " (restored)" suffix to the name (6.1)', async () => {
    const r = await restoreBackup(makeParsed('Family'), 'new', IDS);
    expect(r.ok && r.value.circle.name).toBe('Family (restored)');
  });

  it('cuts the name to 40 code points in total (6.1)', async () => {
    const long = 'x'.repeat(50);
    const r = await restoreBackup(makeParsed(long.slice(0, 40)), 'new', IDS);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(Array.from(r.value.circle.name)).toHaveLength(40);
      expect(r.value.circle.name).toBe('x'.repeat(29) + ' (restored)');
    }
  });

  it('counts code points, not UTF-16 units, when cutting (6.1)', async () => {
    const emoji = '😀'.repeat(40);
    const r = await restoreBackup(makeParsed(emoji), 'new', IDS);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(Array.from(r.value.circle.name)).toHaveLength(40);
      expect(r.value.circle.name.endsWith(' (restored)')).toBe(true);
    }
  });

  it('refuses an existing newCircleId and changes nothing (6.1)', async () => {
    const first = await restoreBackup(makeParsed('First'), 'new', IDS);
    expect(first.ok).toBe(true);
    const beforeCircle = await loadCircle('new');
    const beforeLedger = await loadLedger('new');

    const second = await restoreBackup(makeParsed('Second'), 'new', {
      memberIds: ['q1', 'q2'],
      contributionIds: ['qk1', 'qk2'],
      payoutIds: ['qp1'],
    });
    expect(second.ok).toBe(false);
    if (!second.ok) expect(second.error.code).toBe('STORAGE_FAILED');

    expect(await loadCircle('new')).toEqual(beforeCircle);
    expect(await loadLedger('new')).toEqual(beforeLedger);
    const listed = await listCircles();
    expect(listed.ok && listed.value.circles).toHaveLength(1);
  });
});
