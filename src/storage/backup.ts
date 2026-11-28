import { newLedger, recordContribution, recordPayout } from '../domain/circle';
import type { Circle, Contribution, Ledger, Payout } from '../domain/circle';
import { err, ok } from '../domain/result';
import type { StorageResult } from './errors';
import { rebuildCircle } from './validate';

export interface Backup {
  format: 'candle-circle-backup';
  backupVersion: 1;
  circle: Circle;
  ledger: Ledger;
}

export interface ParsedBackup {
  circle: Circle;
  ledger: Ledger;
}

/** Pure. Copies every field into new plain objects and arrays, so nothing is shared with the inputs. */
export function exportBackup(circle: Circle, ledger: Ledger): Backup {
  return {
    format: 'candle-circle-backup',
    backupVersion: 1,
    circle: {
      id: circle.id,
      name: circle.name,
      contributionKobo: circle.contributionKobo,
      members: circle.members.map((m) => ({ id: m.id, name: m.name })),
      schemaVersion: circle.schemaVersion,
    },
    ledger: {
      circleId: ledger.circleId,
      contributions: ledger.contributions.map((c) => ({
        id: c.id,
        roundIndex: c.roundIndex,
        memberId: c.memberId,
        amountKobo: c.amountKobo,
        paidAt: c.paidAt,
      })),
      payouts: ledger.payouts.map((p) => ({
        id: p.id,
        roundIndex: p.roundIndex,
        recipientId: p.recipientId,
        amountKobo: p.amountKobo,
        paidAt: p.paidAt,
      })),
    },
  };
}

export function backupToJson(backup: Backup): string {
  return JSON.stringify(backup, null, 2);
}

const MAX_BACKUP_CHARS = 1_000_000;
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function invalid(message: string): StorageResult<ParsedBackup> {
  return err('INVALID_BACKUP', message);
}

/** Iterative walk (explicit stack) so deep nesting cannot overflow the call stack. */
function hasForbiddenKey(root: unknown): boolean {
  const stack: unknown[] = [root];
  while (stack.length > 0) {
    const value = stack.pop();
    if (typeof value !== 'object' || value === null) continue;
    if (Array.isArray(value)) {
      for (const item of value as unknown[]) stack.push(item);
    } else {
      for (const key of Object.keys(value)) {
        if (FORBIDDEN_KEYS.has(key)) return true;
        stack.push((value as Record<string, unknown>)[key]);
      }
    }
  }
  return false;
}

function readEntries(raw: unknown, kind: 'contribution' | 'payout'): Contribution[] | Payout[] | null {
  if (!Array.isArray(raw)) return null;
  const out: Array<Contribution | Payout> = [];
  for (const item of raw as unknown[]) {
    if (!isObject(item)) return null;
    const { id, roundIndex, amountKobo, paidAt } = item;
    if (typeof id !== 'string' || typeof roundIndex !== 'number') return null;
    if (typeof amountKobo !== 'number' || typeof paidAt !== 'string') return null;
    if (kind === 'contribution') {
      if (typeof item.memberId !== 'string') return null;
      out.push({ id, roundIndex, memberId: item.memberId, amountKobo, paidAt } as Contribution);
    } else {
      if (typeof item.recipientId !== 'string') return null;
      out.push({ id, roundIndex, recipientId: item.recipientId, amountKobo, paidAt } as Payout);
    }
  }
  return out as Contribution[] | Payout[];
}

/**
 * Checks imported text in a fixed order and returns at the first failure.
 * Never throws. The ledger is replayed through the domain, so every money rule is rechecked.
 */
export function parseBackup(text: string): StorageResult<ParsedBackup> {
  try {
    if (typeof text !== 'string') return invalid('The backup is not text.');
    if (text.length > MAX_BACKUP_CHARS) {
      return err('FILE_TOO_LARGE', 'The backup file is too large.');
    }
    let data: unknown;
    try {
      data = JSON.parse(text);
    } catch {
      return invalid('The backup is not valid JSON.');
    }
    if (!isObject(data)) return invalid('The backup is not an object.');
    if (hasForbiddenKey(data)) return invalid('The backup contains a forbidden key.');
    if (data.format !== 'candle-circle-backup') return invalid('The backup format is not recognised.');
    const version = data.backupVersion;
    if (typeof version !== 'number') return invalid('The backup version is not a number.');
    if (version > 1) return err('UNSUPPORTED_VERSION', 'The backup was made by a newer version.');
    if (version !== 1) return invalid('The backup version is not valid.');

    const built = rebuildCircle(data.circle);
    if (!built.ok) return built;
    const circle = built.value;

    const rawLedger = data.ledger;
    if (!isObject(rawLedger)) return invalid('The payment records are not an object.');
    if (rawLedger.circleId !== circle.id) {
      return invalid('The payment records belong to a different circle.');
    }
    const contributions = readEntries(rawLedger.contributions, 'contribution') as Contribution[] | null;
    const payouts = readEntries(rawLedger.payouts, 'payout') as Payout[] | null;
    if (contributions === null || payouts === null) {
      return invalid('The payment records have the wrong shape.');
    }

    let ledger = newLedger(circle.id);
    let next = 0;
    const replayPayout = (payout: Payout): StorageResult<ParsedBackup> | null => {
      const r = recordPayout(circle, ledger, {
        id: payout.id,
        roundIndex: payout.roundIndex,
        paidAt: payout.paidAt,
      });
      if (!r.ok) return invalid(`A payout was refused: ${r.error.code}`);
      const made = r.value.payouts[r.value.payouts.length - 1];
      if (
        made === undefined ||
        made.recipientId !== payout.recipientId ||
        made.amountKobo !== payout.amountKobo
      ) {
        return invalid('A payout does not match the recipient or amount the rules give.');
      }
      ledger = r.value;
      return null;
    };

    for (const c of contributions) {
      while (next < payouts.length && payouts[next]!.roundIndex < c.roundIndex) {
        const failed = replayPayout(payouts[next]!);
        if (failed) return failed;
        next += 1;
      }
      const r = recordContribution(circle, ledger, {
        id: c.id,
        roundIndex: c.roundIndex,
        memberId: c.memberId,
        amountKobo: c.amountKobo,
        paidAt: c.paidAt,
      });
      if (!r.ok) return invalid(`A contribution was refused: ${r.error.code}`);
      ledger = r.value;
    }
    while (next < payouts.length) {
      const failed = replayPayout(payouts[next]!);
      if (failed) return failed;
      next += 1;
    }
    return ok({ circle, ledger });
  } catch {
    return invalid('The backup could not be read.');
  }
}