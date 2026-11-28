import fc from 'fast-check';
import {
  createCircle,
  newLedger,
  recordContribution,
  recordPayout,
  type Circle,
  type Ledger,
} from '../domain/circle';
import { contributionArb, validMembersArb, validNameArb } from './arbitraries';

export interface CircleAndLedger {
  circle: Circle;
  ledger: Ledger;
}

/** One random step: who pays (index into the members who still owe), how much, and whether in full. */
interface Command {
  pick: number;
  full: boolean;
  part: number;
}

const commandArb: fc.Arbitrary<Command> = fc.record({
  pick: fc.nat({ max: 1000 }),
  full: fc.oneof({ weight: 3, arbitrary: fc.constant(true) }, { weight: 1, arbitrary: fc.constant(false) }),
  part: fc.nat({ max: 1_000_000_000 }),
});

/** Mostly 2 to 8 members, sometimes up to 30. */
const sizeArb: fc.Arbitrary<number> = fc.oneof(
  { weight: 9, arbitrary: fc.integer({ min: 2, max: 8 }) },
  { weight: 1, arbitrary: fc.integer({ min: 9, max: 30 }) },
);

/** A date made from an integer. No clock. */
function dateFrom(n: number): string {
  return new Date(Date.UTC(2024, 0, 1) + n * 3_600_000).toISOString();
}

/** Contributions and payouts only go in through the domain. A refused command is dropped. */
function applyContribution(
  circle: Circle,
  ledger: Ledger,
  memberId: string,
  amount: number,
): Ledger {
  const r = recordContribution(circle, ledger, {
    id: `c${ledger.contributions.length}`,
    roundIndex: ledger.payouts.length,
    memberId,
    amountKobo: amount,
    paidAt: dateFrom(ledger.contributions.length + ledger.payouts.length),
  });
  return r.ok ? r.value : ledger;
}

function payOutIfFull(circle: Circle, ledger: Ledger): Ledger {
  const r = recordPayout(circle, ledger, {
    id: `p${ledger.payouts.length}`,
    roundIndex: ledger.payouts.length,
    paidAt: dateFrom(ledger.contributions.length + ledger.payouts.length),
  });
  return r.ok ? r.value : ledger;
}

/** What each member still owes in the current round, by plain integer sums. */
function owedNow(circle: Circle, ledger: Ledger): Array<{ id: string; owed: number }> {
  const round = ledger.payouts.length;
  return circle.members.map((m) => {
    let paid = 0;
    for (const c of ledger.contributions) {
      if (c.roundIndex === round && c.memberId === m.id) paid += c.amountKobo;
    }
    return { id: m.id, owed: circle.contributionKobo - paid };
  });
}

function run(circle: Circle, commands: readonly Command[], fullRounds: number): Ledger {
  let ledger = newLedger(circle.id);
  // Complete rounds first, so a payout is certain.
  for (let round = 0; round < fullRounds && round < circle.members.length; round++) {
    for (const row of owedNow(circle, ledger)) {
      if (row.owed > 0) ledger = applyContribution(circle, ledger, row.id, row.owed);
    }
    ledger = payOutIfFull(circle, ledger);
  }
  for (const cmd of commands) {
    const owing = owedNow(circle, ledger).filter((row) => row.owed > 0);
    if (owing.length === 0) break; // cycle complete
    const row = owing[cmd.pick % owing.length]!;
    const amount = cmd.full ? row.owed : 1 + (cmd.part % row.owed);
    ledger = applyContribution(circle, ledger, row.id, amount);
    ledger = payOutIfFull(circle, ledger);
  }
  return ledger;
}

function build(
  circleId: string,
  minCommands: number,
  fullRounds: number,
): fc.Arbitrary<CircleAndLedger> {
  return fc
    .tuple(sizeArb, validMembersArb, validNameArb, contributionArb)
    .chain(([size, members, name, contribution]) => {
      const chosen = members.slice(0, size);
      const created = createCircle({
        id: circleId,
        name,
        contributionKobo: contribution,
        memberNames: chosen.map((m) => m.name),
        memberIds: chosen.map((m) => m.id),
      });
      if (!created.ok) throw new Error(`generator built an invalid circle: ${created.error.code}`);
      const circle = created.value;
      return fc
        .array(commandArb, { minLength: minCommands, maxLength: size * size + size })
        .map((commands) => ({ circle, ledger: run(circle, commands, fullRounds) }));
    });
}

/** A valid circle and a ledger of any length, from none to a finished cycle. */
export function circleAndLedgerArb(circleId = 'k0'): fc.Arbitrary<CircleAndLedger> {
  return build(circleId, 0, 0);
}

/** A valid circle and ledger with at least one contribution (for P3). */
export function circleWithContributionArb(circleId = 'k0'): fc.Arbitrary<CircleAndLedger> {
  return build(circleId, 1, 0);
}

/** A valid circle and ledger with at least one payout (for P3). */
export function circleWithPayoutArb(circleId = 'k0'): fc.Arbitrary<CircleAndLedger> {
  return build(circleId, 0, 1);
}

export const validCircleAndLedgerArb: fc.Arbitrary<CircleAndLedger> = circleAndLedgerArb();

/** The plain backup object for a circle and ledger, copied by hand. Same shape as the design's `Backup`. */
export function backupObject(circle: Circle, ledger: Ledger) {
  return {
    format: 'candle-circle-backup' as const,
    backupVersion: 1 as const,
    circle: {
      id: circle.id,
      name: circle.name,
      contributionKobo: circle.contributionKobo,
      members: circle.members.map((m) => ({ id: m.id, name: m.name })),
      schemaVersion: 1 as const,
    },
    ledger: {
      circleId: ledger.circleId,
      contributions: ledger.contributions.map((c) => ({ ...c })),
      payouts: ledger.payouts.map((p) => ({ ...p })),
    },
  };
}

/** Fresh ids for restoreBackup (P5). Counts match the circle and ledger. `tag` keeps sets apart. */
export function freshRestoreIds(circle: Circle, ledger: Ledger, tag = 'r') {
  return {
    memberIds: circle.members.map((_, i) => `${tag}-m${i}`),
    contributionIds: ledger.contributions.map((_, i) => `${tag}-c${i}`),
    payoutIds: ledger.payouts.map((_, i) => `${tag}-p${i}`),
  };
}

/** Distinct ids for 0 to 3 other circles saved beside the restored one (P5). Never 'k0' or 'restored'. */
export const otherCircleIdsArb: fc.Arbitrary<string[]> = fc
  .integer({ min: 0, max: 3 })
  .map((n) => Array.from({ length: n }, (_, i) => `other${i}`));
