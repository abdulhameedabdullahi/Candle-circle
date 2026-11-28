import { describe, expect, it } from 'vitest';
import { createCircle, newLedger, recordContribution, recordPayout } from '../domain/circle';
import type { Circle, Ledger } from '../domain/circle';
import { deepFreeze } from '../test/freeze';
import { backupToJson, exportBackup, parseBackup } from './backup';

function makeCircle(): Circle {
  const built = createCircle({
    id: 'c1',
    name: 'Family',
    contributionKobo: 100,
    memberNames: ['Ada', 'Bola'],
    memberIds: ['m1', 'm2'],
  });
  if (!built.ok) throw new Error(built.error.message);
  return built.value;
}

function makeLedger(circle: Circle): Ledger {
  let ledger = newLedger(circle.id);
  const steps = [
    (l: Ledger) => recordContribution(circle, l, { id: 'k1', roundIndex: 0, memberId: 'm1', amountKobo: 100, paidAt: '2024-01-01' }),
    (l: Ledger) => recordContribution(circle, l, { id: 'k2', roundIndex: 0, memberId: 'm2', amountKobo: 100, paidAt: '2024-01-02' }),
    (l: Ledger) => recordPayout(circle, l, { id: 'p1', roundIndex: 0, paidAt: '2024-01-03' }),
  ];
  for (const step of steps) {
    const r = step(ledger);
    if (!r.ok) throw new Error(r.error.message);
    ledger = r.value;
  }
  return ledger;
}

function validObject(): Record<string, any> {
  const circle = makeCircle();
  return JSON.parse(backupToJson(exportBackup(circle, makeLedger(circle))));
}

function code(text: unknown): string | undefined {
  const r = parseBackup(text as string);
  return r.ok ? undefined : r.error.code;
}

describe('exportBackup', () => {
  it('has the documented shape (5.1)', () => {
    const circle = makeCircle();
    const ledger = makeLedger(circle);
    const backup = exportBackup(circle, ledger);
    expect(backup.format).toBe('candle-circle-backup');
    expect(backup.backupVersion).toBe(1);
    expect(backup.circle).toEqual(circle);
    expect(backup.ledger).toEqual(ledger);
    expect(backup.circle).not.toBe(circle);
    expect(backup.circle.members).not.toBe(circle.members);
    expect(backup.ledger.contributions).not.toBe(ledger.contributions);
  });

  it('is pure: frozen inputs are accepted and unchanged (5.1)', () => {
    const circle = deepFreeze(makeCircle());
    const ledger = deepFreeze(makeLedger(makeCircle()));
    const before = JSON.stringify([circle, ledger]);
    expect(() => exportBackup(circle, ledger)).not.toThrow();
    expect(JSON.stringify([circle, ledger])).toBe(before);
  });

  it('writes JSON with two-space indentation (5.2)', () => {
    const circle = makeCircle();
    const json = backupToJson(exportBackup(circle, newLedger(circle.id)));
    expect(json).toBe(JSON.stringify(JSON.parse(json), null, 2));
    expect(json.split('\n')[1]).toBe('  "format": "candle-circle-backup",');
  });

  it('round-trips through parseBackup (6.1)', () => {
    const circle = makeCircle();
    const ledger = makeLedger(circle);
    const parsed = parseBackup(backupToJson(exportBackup(circle, ledger)));
    expect(parsed).toEqual({ ok: true, value: { circle, ledger } });
  });
});

describe('parseBackup failures', () => {
  it('rejects non-string input (6.1)', () => {
    expect(code(42)).toBe('INVALID_BACKUP');
    expect(code(undefined)).toBe('INVALID_BACKUP');
    expect(code(null)).toBe('INVALID_BACKUP');
  });

  it('rejects text that is not JSON (6.1)', () => {
    expect(code('{not json')).toBe('INVALID_BACKUP');
  });

  it('rejects JSON that is not an object (6.1)', () => {
    expect(code('[]')).toBe('INVALID_BACKUP');
    expect(code('"x"')).toBe('INVALID_BACKUP');
    expect(code('null')).toBe('INVALID_BACKUP');
    expect(code('5')).toBe('INVALID_BACKUP');
  });

  it('rejects a wrong format (6.2)', () => {
    const o = validObject();
    o.format = 'other';
    expect(code(JSON.stringify(o))).toBe('INVALID_BACKUP');
  });

  it('rejects a newer backupVersion as UNSUPPORTED_VERSION (6.3)', () => {
    const o = validObject();
    o.backupVersion = 2;
    expect(code(JSON.stringify(o))).toBe('UNSUPPORTED_VERSION');
  });

  it('rejects version 0 and negative versions as INVALID_BACKUP (6.3)', () => {
    for (const v of [0, -1]) {
      const o = validObject();
      o.backupVersion = v;
      expect(code(JSON.stringify(o))).toBe('INVALID_BACKUP');
    }
  });

  it('accepts exactly 1,000,000 characters of input as not too large (6.4)', () => {
    expect(code(' '.repeat(1_000_000))).toBe('INVALID_BACKUP');
  });

  it('rejects 1,000,001 characters as FILE_TOO_LARGE (6.4)', () => {
    expect(code(' '.repeat(1_000_001))).toBe('FILE_TOO_LARGE');
  });

  it.each(['__proto__', 'constructor', 'prototype'])('rejects the forbidden key %s (6.5)', (key) => {
    const top = `{"${key}":{},"format":"candle-circle-backup","backupVersion":1}`;
    expect(code(top)).toBe('INVALID_BACKUP');

    const o = validObject();
    const json = JSON.stringify(o).replace('"name":"Ada"', `"name":"Ada","${key}":{"x":1}`);
    expect(json).toContain(`"${key}"`);
    expect(code(json)).toBe('INVALID_BACKUP');
  });

  it('drops extra fields (6.6)', () => {
    const o = validObject();
    o.extra = 1;
    o.circle.extra = 'x';
    o.circle.members[0].extra = 'x';
    o.ledger.extra = 'x';
    o.ledger.contributions[0].extra = 'x';
    o.ledger.payouts[0].extra = 'x';
    const parsed = parseBackup(JSON.stringify(o));
    const circle = makeCircle();
    expect(parsed).toEqual({ ok: true, value: { circle, ledger: makeLedger(circle) } });
  });

  it('puts the domain replay error code in the message (6.6)', () => {
    const o = validObject();
    o.ledger.contributions[0].amountKobo = 150;
    const r = parseBackup(JSON.stringify(o));
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.error.code).toBe('INVALID_BACKUP');
      expect(r.error.message).toContain('OVERPAYMENT');
    }
  });
});
