import { createCircle, newLedger, recordContribution, recordPayout } from '../domain/circle';
import type { Ledger } from '../domain/circle';
import { err, ok } from '../domain/result';
import type { ParsedBackup } from './backup';
import { CIRCLES_STORE, LEDGERS_STORE, runStorage } from './db';
import type { StorageResult } from './errors';
import { enqueue } from './queue';

export interface RestoreIds {
  memberIds: string[];
  contributionIds: string[];
  payoutIds: string[];
}

const SUFFIX = ' (restored)';
const MAX_BASE_CODE_POINTS = 29;

function failed(message: string): StorageResult<ParsedBackup> {
  return err('STORAGE_FAILED', message);
}

/**
 * Stores a parsed backup as a new circle with caller-supplied ids.
 * One queued task, one readwrite transaction. Never overwrites an existing circle.
 */
export function restoreBackup(
  parsed: ParsedBackup,
  newCircleId: string,
  newIds: RestoreIds,
): Promise<StorageResult<ParsedBackup>> {
  return enqueue(() =>
    runStorage<ParsedBackup>(async (db) => {
      const { circle, ledger } = parsed;
      if (
        newIds.memberIds.length !== circle.members.length ||
        newIds.contributionIds.length !== ledger.contributions.length ||
        newIds.payoutIds.length !== ledger.payouts.length
      ) {
        return failed('The restore could not be done: the new ids do not match the backup.');
      }

      const baseName = Array.from(circle.name).slice(0, MAX_BASE_CODE_POINTS).join('').trim();
      const created = createCircle({
        id: newCircleId,
        name: baseName + SUFFIX,
        contributionKobo: circle.contributionKobo,
        memberNames: circle.members.map((m) => m.name),
        memberIds: newIds.memberIds,
      });
      if (!created.ok) return failed(`The circle could not be restored: ${created.error.code}`);
      const newCircle = created.value;

      const idMap = new Map<string, string>();
      circle.members.forEach((m, i) => idMap.set(m.id, newIds.memberIds[i]!));

      let next: Ledger = newLedger(newCircleId);
      let payoutIndex = 0;
      const replayPayout = (): string | null => {
        const old = ledger.payouts[payoutIndex]!;
        const r = recordPayout(newCircle, next, {
          id: newIds.payoutIds[payoutIndex]!,
          roundIndex: old.roundIndex,
          paidAt: old.paidAt,
        });
        if (!r.ok) return r.error.code;
        next = r.value;
        payoutIndex += 1;
        return null;
      };

      for (let i = 0; i < ledger.contributions.length; i += 1) {
        const c = ledger.contributions[i]!;
        while (payoutIndex < ledger.payouts.length && ledger.payouts[payoutIndex]!.roundIndex < c.roundIndex) {
          const code = replayPayout();
          if (code !== null) return failed(`A payout could not be restored: ${code}`);
        }
        const memberId = idMap.get(c.memberId);
        if (memberId === undefined) return failed('A payment could not be restored: UNKNOWN_MEMBER');
        const r = recordContribution(newCircle, next, {
          id: newIds.contributionIds[i]!,
          roundIndex: c.roundIndex,
          memberId,
          amountKobo: c.amountKobo,
          paidAt: c.paidAt,
        });
        if (!r.ok) return failed(`A payment could not be restored: ${r.error.code}`);
        next = r.value;
      }
      while (payoutIndex < ledger.payouts.length) {
        const code = replayPayout();
        if (code !== null) return failed(`A payout could not be restored: ${code}`);
      }

      const tx = db.transaction([CIRCLES_STORE, LEDGERS_STORE], 'readwrite');
      const existing: unknown = await tx.objectStore(CIRCLES_STORE).get(newCircleId);
      if (existing !== undefined) {
        await tx.done;
        return failed('A circle with that id already exists.');
      }
      await tx.objectStore(CIRCLES_STORE).add(newCircle);
      await tx.objectStore(LEDGERS_STORE).add(next);
      await tx.done;
      return ok({ circle: newCircle, ledger: next });
    }),
  );
}
