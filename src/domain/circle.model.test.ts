import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { PROPERTY_OPTIONS, validMembersArb } from '../test/arbitraries';
import { deepFreeze } from '../test/freeze';
import {
  EMPTY_MODEL_STATE,
  modelCollected,
  modelCurrentRound,
  modelPaidBy,
  modelPot,
  modelStep,
  type ModelCircle,
  type ModelCommand,
  type ModelState,
} from '../test/ledgerModel';
import {
  createCircle,
  currentRoundIndex,
  cycleProgress,
  heldKobo,
  newLedger,
  recordContribution,
  recordPayout,
  type Circle,
  type Ledger,
} from './circle';

/**
 * P4: model-based test. Random contribute and payout commands, often with wrong
 * arguments, are run against the real functions and the independent model in
 * src/test/ledgerModel.ts. Requirements 5.8, 6.x and money rules 3 to 6.
 *
 * Bad amounts (0, negative, fractional, NaN, Infinity) are deliberate invalid
 * input for the INVALID_AMOUNT check. They never become stored money.
 */

type RoundPick =
  | { kind: 'current' }
  | { kind: 'exact'; value: number }
  | { kind: 'offset'; value: number };

type AmountPick =
  | { kind: 'full' }
  | { kind: 'exact'; value: number }
  | { kind: 'over' }
  | { kind: 'bad'; value: number };

/** 
extUnpaid picks the first member who has not paid in full for the chosen round, so rounds can fill. */
type MemberPick = { kind: 'index'; value: number } | { kind: 'unknown' } | { kind: 'nextUnpaid' };

interface RawCommand {
  /** guided plays the next sensible step: fill the current round, then pay it out. */
  type: 'contribute' | 'payout' | 'guided';
  round: RoundPick;
  amount: AmountPick;
  member: MemberPick;
  /** null means a fresh id. A number reuses the id of an earlier step. */
  reuseId: number | null;
}

const roundPickArb: fc.Arbitrary<RoundPick> = fc.oneof(
  { weight: 6, arbitrary: fc.constant<RoundPick>({ kind: 'current' }) },
  { weight: 3, arbitrary: fc.nat({ max: 31 }).map((value): RoundPick => ({ kind: 'exact', value })) },
  { weight: 1, arbitrary: fc.integer({ min: -3, max: -1 }).map((value): RoundPick => ({ kind: 'exact', value })) },
  { weight: 1, arbitrary: fc.constantFrom<RoundPick>(
    { kind: 'exact', value: 1.5 },
    { kind: 'exact', value: Number.NaN },
    { kind: 'exact', value: Number.MAX_SAFE_INTEGER },
  ) },
  { weight: 2, arbitrary: fc.integer({ min: 1, max: 3 }).map((value): RoundPick => ({ kind: 'offset', value })) },
  // Earlier rounds, which may already be paid out (ROUND_CLOSED, ALREADY_PAID_OUT).
  { weight: 2, arbitrary: fc.integer({ min: -3, max: -1 }).map((value): RoundPick => ({ kind: 'offset', value })) },
);

const amountPickArb: fc.Arbitrary<AmountPick> = fc.oneof(
  { weight: 6, arbitrary: fc.constant<AmountPick>({ kind: 'full' }) },
  { weight: 4, arbitrary: fc.integer({ min: 1, max: 5 }).map((value): AmountPick => ({ kind: 'exact', value })) },
  { weight: 2, arbitrary: fc.constant<AmountPick>({ kind: 'over' }) },
  { weight: 1, arbitrary: fc.constantFrom<AmountPick>(
    { kind: 'bad', value: 0 },
    { kind: 'bad', value: -1 },
    { kind: 'bad', value: 1.5 },
    { kind: 'bad', value: Number.NaN },
    { kind: 'bad', value: Number.POSITIVE_INFINITY },
    { kind: 'bad', value: Number.MAX_SAFE_INTEGER + 2 },
  ) },
);

const memberPickArb: fc.Arbitrary<MemberPick> = fc.oneof(
  { weight: 20, arbitrary: fc.constant<MemberPick>({ kind: 'nextUnpaid' }) },
  { weight: 12, arbitrary: fc.nat({ max: 29 }).map((value): MemberPick => ({ kind: 'index', value })) },
  { weight: 1, arbitrary: fc.constant<MemberPick>({ kind: 'unknown' }) },
);

const rawCommandArb: fc.Arbitrary<RawCommand> = fc.record({
  type: fc.constantFrom<'contribute' | 'payout' | 'guided'>('contribute', 'contribute', 'payout', 'guided'),
  round: roundPickArb,
  amount: amountPickArb,
  member: memberPickArb,
  reuseId: fc.oneof({ weight: 8, arbitrary: fc.constant(null) }, { weight: 1, arbitrary: fc.nat({ max: 200 }) }),
});

/** Small contributions let rounds fill in a few commands; the occasional large one covers big pots. */
const smallContributionArb = fc.oneof(
  { weight: 4, arbitrary: fc.integer({ min: 1, max: 5 }) },
  { weight: 1, arbitrary: fc.integer({ min: 1, max: 1_000_000_000 }) },
);

/** Few members make full cycles reachable; sometimes up to 30. */
const circleSetupArb = fc.record({
  members: fc.oneof(
    { weight: 4, arbitrary: validMembersArb.map((m) => m.slice(0, 4)).filter((m) => m.length >= 2) },
    { weight: 1, arbitrary: validMembersArb },
  ),
  contribution: smallContributionArb,
});

/** Mostly guided steps, with some noise, so full rounds and completed cycles are common. */
const guidedCommandArb: fc.Arbitrary<RawCommand> = fc.oneof(
  { weight: 4, arbitrary: rawCommandArb.map((raw): RawCommand => ({ ...raw, type: 'guided' })) },
  { weight: 1, arbitrary: rawCommandArb },
);

const sequenceArb = fc.oneof(
  { weight: 2, arbitrary: fc.array(rawCommandArb, { minLength: 1, maxLength: 120 }) },
  { weight: 1, arbitrary: fc.array(guidedCommandArb, { minLength: 20, maxLength: 150 }) },
);

function resolve(
  raw: RawCommand,
  step: number,
  circle: Circle,
  state: ModelState,
): ModelCommand & { memberId?: string } {
  const model = toModelCircle(circle);
  const current = modelCurrentRound(model, state);
  const last = circle.members.length - 1;
  const base = current ?? last;

  let roundIndex: number;
  switch (raw.round.kind) {
    case 'current':
      roundIndex = base;
      break;
    case 'offset':
      roundIndex = base + raw.round.value;
      break;
    default:
      roundIndex = raw.round.value;
  }

  const id = raw.reuseId !== null && raw.reuseId < step ? `cmd-${raw.reuseId}` : `cmd-${step}`;

  if (raw.type === 'guided') {
    if (current === null) return { type: 'payout', id, roundIndex: last };
    if (modelCollected(state, current) === modelPot(model)) return { type: 'payout', id, roundIndex: current };
    const member = circle.members.find((m) => modelPaidBy(state, current, m.id) < circle.contributionKobo);
    if (!member) return { type: 'payout', id, roundIndex: current };
    return {
      type: 'contribute',
      id,
      roundIndex: current,
      memberId: member.id,
      amountKobo: circle.contributionKobo - modelPaidBy(state, current, member.id),
    };
  }

  if (raw.type === 'payout') return { type: 'payout', id, roundIndex };

  const contributionRound = roundIndex;
  const memberId =
    raw.member.kind === 'nextUnpaid'
      ? (circle.members.find((m) => modelPaidBy(state, contributionRound, m.id) < circle.contributionKobo) ?? circle.members[0]!).id
      : raw.member.kind === 'unknown'
      ? 'no-such-member'
      : (circle.members[raw.member.value % circle.members.length] as { id: string }).id;

  let amountKobo: number;
  switch (raw.amount.kind) {
    case 'full':
      amountKobo = circle.contributionKobo;
      break;
    case 'over':
      amountKobo = circle.contributionKobo + 1;
      break;
    default:
      amountKobo = raw.amount.value;
  }
  return { type: 'contribute', id, roundIndex, memberId, amountKobo };
}

function toModelCircle(circle: Circle): ModelCircle {
  return { contributionKobo: circle.contributionKobo, memberIds: circle.members.map((m) => m.id) };
}

/** Projects a real ledger onto the model's state shape. */
function toModelState(ledger: Ledger): ModelState {
  return {
    contributions: ledger.contributions.map((c) => ({
      id: c.id,
      roundIndex: c.roundIndex,
      memberId: c.memberId,
      amountKobo: c.amountKobo,
    })),
    payouts: ledger.payouts.map((p) => ({
      id: p.id,
      roundIndex: p.roundIndex,
      recipientId: p.recipientId,
      amountKobo: p.amountKobo,
    })),
  };
}

/** Money rules that must hold in every reachable ledger. */
function checkMoneyRules(circle: Circle, ledger: Ledger): void {
  const model = toModelCircle(circle);
  const state = toModelState(ledger);
  const pot = modelPot(model);
  const n = circle.members.length;

  // Payouts: at most one per round, at most members.length, recipient and amount fixed by the circle.
  expect(ledger.payouts.length).toBeLessThanOrEqual(n);
  expect(new Set(ledger.payouts.map((p) => p.roundIndex)).size).toBe(ledger.payouts.length);
  for (const p of ledger.payouts) {
    expect(p.recipientId).toBe(circle.members[p.roundIndex]?.id);
    expect(p.amountKobo).toBe(pot);
    expect(modelCollected(state, p.roundIndex)).toBe(pot);
  }

  // No member is over their contribution in any round.
  for (const c of ledger.contributions) {
    expect(c.amountKobo).toBeGreaterThanOrEqual(1);
    expect(Number.isSafeInteger(c.amountKobo)).toBe(true);
    expect(modelPaidBy(state, c.roundIndex, c.memberId)).toBeLessThanOrEqual(circle.contributionKobo);
  }

  // Contributions only exist for rounds up to the current one (or paid-out rounds).
  const current = modelCurrentRound(model, state);
  for (const c of ledger.contributions) {
    if (current !== null) expect(c.roundIndex).toBeLessThanOrEqual(current);
  }

  // Conservation: held = contributed - paid out, and equals what sits in unpaid rounds.
  const contributed = ledger.contributions.reduce((s, c) => s + c.amountKobo, 0);
  const paid = ledger.payouts.reduce((s, p) => s + p.amountKobo, 0);
  const held = heldKobo(ledger);
  expect(held.ok).toBe(true);
  if (held.ok) expect(held.value).toBe(contributed - paid);
  expect(contributed - paid).toBeGreaterThanOrEqual(0);

  // The real round helpers agree with the model.
  expect(currentRoundIndex(circle, ledger)).toBe(current);
  const progress = cycleProgress(circle, ledger);
  expect(progress.roundsPaidOut).toBe(ledger.payouts.length);
  expect(progress.complete).toBe(ledger.payouts.length === n);
}

type Setup = { members: Array<{ id: string; name: string }>; contribution: number };

/** What one generated sequence reached. */
interface SequenceReport {
  fullRound: boolean;
  completedCycle: boolean;
  errorCodes: Set<string>;
}

/** Runs one sequence against the real functions and the model. Returns null when the setup is not a valid circle. */
function runSequence(setup: Setup, raws: readonly RawCommand[]): SequenceReport | null {
  const created = createCircle({
    id: 'circle-1',
    name: 'Test circle',
    contributionKobo: setup.contribution,
    memberNames: setup.members.map((m) => m.name),
    memberIds: setup.members.map((m) => m.id),
  });
  if (!created.ok) return null;
  const circle = deepFreeze(created.value);

  let ledger: Ledger = deepFreeze(newLedger(circle.id));
  let state: ModelState = EMPTY_MODEL_STATE;
  const model = toModelCircle(circle);
  const report: SequenceReport = { fullRound: false, completedCycle: false, errorCodes: new Set() };

  raws.forEach((raw, step) => {
    const cmd = resolve(raw, step, circle, state);
    const before = structuredClone(ledger);
    const expected = modelStep(model, state, cmd);

    const actual =
      cmd.type === 'contribute'
        ? recordContribution(circle, ledger, {
            id: cmd.id,
            roundIndex: cmd.roundIndex,
            memberId: cmd.memberId,
            amountKobo: cmd.amountKobo,
            paidAt: '2025-01-01T00:00:00.000Z',
          })
        : recordPayout(circle, ledger, {
            id: cmd.id,
            roundIndex: cmd.roundIndex,
            paidAt: '2025-01-01T00:00:00.000Z',
          });

    if (expected.ok) {
      expect(actual.ok).toBe(true);
      if (!actual.ok) return;
      expect(toModelState(actual.value)).toEqual(expected.state);
      // The input ledger is untouched and a new object is returned.
      expect(ledger).toEqual(before);
      expect(actual.value).not.toBe(ledger);
      ledger = deepFreeze(actual.value);
      state = expected.state;
    } else {
      expect(actual.ok).toBe(false);
      if (actual.ok) return;
      expect(actual.error.code).toBe(expected.code);
      expect(ledger).toEqual(before);
      report.errorCodes.add(actual.error.code);
    }
    checkMoneyRules(circle, ledger);
  });

  // A payout is only recorded for a round that collected the whole pot.
  report.fullRound = ledger.payouts.length > 0;
  report.completedCycle = ledger.payouts.length === circle.members.length;
  return report;
}

// **Validates: Requirements 5.8, 6.1, 6.2, 6.3, 6.4, 6.5**
describe('P4: ledger model', () => {
  it('matches the independent model for random contribute and payout sequences', () => {
    fc.assert(
      fc.property(circleSetupArb, sequenceArb, (setup, raws) => {
        // validMembersArb names are valid and distinct (case-insensitively may collide); skip those.
        const report = runSequence(setup, raws);
        fc.pre(report !== null);
      }),
      PROPERTY_OPTIONS,
    );
  }, 60000);

  // Error codes the two commands can return. createCircle and orderByDraw codes cannot come from them.
  const REACHABLE_CODES = [
    'INVALID_AMOUNT',
    'INVALID_ROUND',
    'FUTURE_ROUND',
    'ROUND_CLOSED',
    'OVERPAYMENT',
    'UNKNOWN_MEMBER',
    'DUPLICATE_ID',
    'CYCLE_COMPLETE',
    'NOT_CURRENT_ROUND',
    'ROUND_NOT_FULL',
    'ALREADY_PAID_OUT',
  ];

  // **Validates: Requirements 5.8, 6.2, 6.3, 6.5**
  it('reaches a full round, a completed cycle and every error code in 500 runs', () => {
    let fullRounds = 0;
    let completedCycles = 0;
    const codeCounts = new Map<string, number>(REACHABLE_CODES.map((code) => [code, 0]));

    fc.assert(
      fc.property(circleSetupArb, sequenceArb, (setup, raws) => {
        const report = runSequence(setup, raws);
        fc.pre(report !== null);
        if (report === null) return;
        if (report.fullRound) fullRounds++;
        if (report.completedCycle) completedCycles++;
        for (const code of report.errorCodes) codeCounts.set(code, (codeCounts.get(code) ?? 0) + 1);
      }),
      { ...PROPERTY_OPTIONS, numRuns: 500 },
    );

    const report = [
      `sequences reaching a full round: ${fullRounds}`,
      `sequences reaching a completed cycle: ${completedCycles}`,
      ...[...codeCounts].map(([code, count]) => `sequences with ${code}: ${count}`),
    ].join('\n');
    console.log(`P4 coverage over 500 runs\n${report}`);

    expect(fullRounds, report).toBeGreaterThan(0);
    expect(completedCycles, report).toBeGreaterThan(0);
    for (const [code, count] of codeCounts) expect(count, `${code} never reached\n${report}`).toBeGreaterThan(0);
  }, 120000);
});