import { addKobo, koboFromInt, MAX_KOBO, mulKobo, type Kobo } from './money';
import { err, ok, type Result } from './result';

export type CircleErrorCode =
  | 'INVALID_NAME' | 'INVALID_AMOUNT' | 'TOO_FEW_MEMBERS' | 'TOO_MANY_MEMBERS'
  | 'DUPLICATE_MEMBER' | 'ID_COUNT_MISMATCH' | 'NOT_ENOUGH_RANDOMS' | 'UNKNOWN_MEMBER'
  | 'INVALID_ROUND' | 'FUTURE_ROUND' | 'ROUND_CLOSED' | 'OVERPAYMENT'
  | 'NOT_CURRENT_ROUND' | 'ROUND_NOT_FULL' | 'ALREADY_PAID_OUT' | 'DUPLICATE_ID'
  | 'CYCLE_COMPLETE';

export type CircleResult<T> = Result<T, CircleErrorCode>;

export interface Member {
  id: string;
  name: string;
}

export interface Circle {
  id: string;
  name: string;
  contributionKobo: Kobo;
  members: Member[];
  schemaVersion: 1;
}

export interface Contribution {
  id: string;
  roundIndex: number;
  memberId: string;
  amountKobo: Kobo;
  paidAt: string;
}

export interface Payout {
  id: string;
  roundIndex: number;
  recipientId: string;
  amountKobo: Kobo;
  paidAt: string;
}

export interface Ledger {
  circleId: string;
  contributions: Contribution[];
  payouts: Payout[];
}

const STRIP_PATTERN = /[\u0000-\u001F\u007F\u202A-\u202E\u2066-\u2069]/g;
const MAX_NAME_CODE_POINTS = 40;

/**
 * Cleans a user-entered name. An empty result means the name is invalid (INVALID_NAME).
 * Idempotent: the final trim covers a cut that ends on a space.
 */
export function sanitiseName(raw: string): string {
  const cleaned = raw
    .replace(STRIP_PATTERN, '')
    .normalize('NFC')
    .replace(/\s+/g, ' ')
    .trim();
  return Array.from(cleaned).slice(0, MAX_NAME_CODE_POINTS).join('').trim();
}

export interface CreateCircleInput {
  id: string;
  name: string;
  contributionKobo: number;
  memberNames: readonly string[];
  memberIds: readonly string[];
}

const MIN_MEMBERS = 2;
const MAX_MEMBERS = 30;

/**
 * Builds a circle after the fixed check order in design.md:
 * contribution, member count, id count, duplicate id, names, duplicate member.
 * Stored names are sanitised. Never throws.
 */
export function createCircle(input: CreateCircleInput): CircleResult<Circle> {
  const { id, name, contributionKobo, memberNames, memberIds } = input;

  // 1. Contribution, including an unsafe pot.
  if (
    !Number.isSafeInteger(contributionKobo) ||
    contributionKobo < 1 ||
    contributionKobo > MAX_KOBO
  ) {
    return err('INVALID_AMOUNT', 'Contribution must be a whole number of kobo from 1 to 1,000,000,000.');
  }
  const contribution = koboFromInt(contributionKobo);
  if (!contribution.ok) {
    return err('INVALID_AMOUNT', 'Contribution must be a whole number of kobo from 1 to 1,000,000,000.');
  }
  const pot = mulKobo(contribution.value, memberNames.length);
  if (!pot.ok) {
    return err('INVALID_AMOUNT', 'The pot is too big to keep safely.');
  }

  // 2. Member count, on memberNames.
  if (memberNames.length < MIN_MEMBERS) {
    return err('TOO_FEW_MEMBERS', 'A circle needs at least 2 members.');
  }
  if (memberNames.length > MAX_MEMBERS) {
    return err('TOO_MANY_MEMBERS', 'A circle can have at most 30 members.');
  }

  // 3. Id count.
  if (memberIds.length !== memberNames.length) {
    return err('ID_COUNT_MISMATCH', 'Each member needs exactly one id.');
  }

  // 4. Unique ids.
  if (new Set(memberIds).size !== memberIds.length) {
    return err('DUPLICATE_ID', 'Member ids must be unique.');
  }

  // 5. Names: circle first, then each member in order.
  const circleName = sanitiseName(name);
  if (circleName === '') {
    return err('INVALID_NAME', 'Give the circle a name.');
  }
  const cleanNames: string[] = [];
  for (const raw of memberNames) {
    const clean = sanitiseName(raw);
    if (clean === '') {
      return err('INVALID_NAME', 'Every member needs a name.');
    }
    cleanNames.push(clean);
  }

  // 6. Duplicate members, after sanitise and lower-casing.
  const seen = new Set<string>();
  for (const clean of cleanNames) {
    const key = clean.toLowerCase();
    if (seen.has(key)) {
      return err('DUPLICATE_MEMBER', 'Two members have the same name.');
    }
    seen.add(key);
  }

  const members: Member[] = cleanNames.map((memberName, i) => ({
    id: memberIds[i] as string,
    name: memberName,
  }));

  return ok({
    id,
    name: circleName,
    contributionKobo: contribution.value,
    members,
    schemaVersion: 1,
  });
}

/**
 * Fisher-Yates shuffle driven only by the supplied numbers in [0, 1).
 * Uses the first members.length - 1 numbers; extras are checked but unused.
 * Check order: NOT_ENOUGH_RANDOMS, then INVALID_AMOUNT. Never mutates input, never throws.
 */
export function orderByDraw(
  members: readonly Member[],
  randoms: readonly number[],
): CircleResult<Member[]> {
  if (randoms.length < members.length - 1) {
    return err('NOT_ENOUGH_RANDOMS', 'Not enough random numbers for this draw.');
  }
  for (const r of randoms) {
    if (typeof r !== 'number' || !Number.isFinite(r) || r < 0 || r >= 1) {
      return err('INVALID_AMOUNT', 'Random numbers must be at least 0 and below 1.');
    }
  }

  const result = [...members];
  let next = 0;
  for (let i = result.length - 1; i >= 1; i--) {
    const j = Math.floor((randoms[next] as number) * (i + 1));
    next++;
    const tmp = result[i] as Member;
    result[i] = result[j] as Member;
    result[j] = tmp;
  }
  return ok(result);
}

/** An empty ledger for a circle. */
export function newLedger(circleId: string): Ledger {
  return { circleId, contributions: [], payouts: [] };
}

/**
 * The lowest round (0 to members.length - 1) with no payout, or null when every round is paid out.
 */
export function currentRoundIndex(circle: Circle, ledger: Ledger): number | null {
  const paid = new Set<number>();
  for (const p of ledger.payouts) paid.add(p.roundIndex);
  for (let i = 0; i < circle.members.length; i++) {
    if (!paid.has(i)) return i;
  }
  return null;
}

export interface CycleProgress {
  roundsPaidOut: number;
  totalRounds: number;
  complete: boolean;
}

/** Counts distinct paid-out rounds against the member count. */
export function cycleProgress(circle: Circle, ledger: Ledger): CycleProgress {
  const roundsPaidOut = new Set(ledger.payouts.map((p) => p.roundIndex)).size;
  const totalRounds = circle.members.length;
  return { roundsPaidOut, totalRounds, complete: roundsPaidOut === totalRounds };
}

export interface RecordContributionCommand {
  id: string;
  roundIndex: number;
  memberId: string;
  amountKobo: number;
  paidAt: string;
}

/**
 * Adds a contribution and returns a new ledger. Inputs are never mutated and nothing throws.
 * Check order from design.md: amount, round range, cycle complete, future round,
 * round closed, unknown member, duplicate id, overpayment.
 */
export function recordContribution(
  circle: Circle,
  ledger: Ledger,
  cmd: RecordContributionCommand,
): CircleResult<Ledger> {
  const { id, roundIndex, memberId, amountKobo, paidAt } = cmd;

  // 1. Amount.
  if (!Number.isSafeInteger(amountKobo) || amountKobo < 1) {
    return err('INVALID_AMOUNT', 'An amount must be a whole number of kobo, at least 1.');
  }

  // 2. Round range.
  if (!Number.isInteger(roundIndex) || roundIndex < 0 || roundIndex > circle.members.length - 1) {
    return err('INVALID_ROUND', 'That round does not exist in this circle.');
  }

  // 3. Cycle complete.
  const current = currentRoundIndex(circle, ledger);
  if (current === null) {
    return err('CYCLE_COMPLETE', 'Every round has been paid out.');
  }

  // 4. Future round.
  if (roundIndex > current) {
    return err('FUTURE_ROUND', 'That round has not started yet.');
  }

  // 5. Round closed.
  if (ledger.payouts.some((p) => p.roundIndex === roundIndex)) {
    return err('ROUND_CLOSED', 'That round has already been paid out.');
  }

  // 6. Member.
  if (!circle.members.some((m) => m.id === memberId)) {
    return err('UNKNOWN_MEMBER', 'That member is not in this circle.');
  }

  // 7. Ids are unique across contributions and payouts.
  if (
    ledger.contributions.some((c) => c.id === id) ||
    ledger.payouts.some((p) => p.id === id)
  ) {
    return err('DUPLICATE_ID', 'That id has already been used.');
  }

  // 8. Overpayment.
  let paid = 0;
  for (const c of ledger.contributions) {
    if (c.roundIndex === roundIndex && c.memberId === memberId) {
      const sum = addKobo(koboFromSafeNumber(paid), c.amountKobo);
      if (!sum.ok) return err('INVALID_AMOUNT', 'The ledger holds an amount that cannot be added.');
      paid = sum.value;
    }
  }
  if (paid + amountKobo > circle.contributionKobo) {
    return err('OVERPAYMENT', 'That would be more than this member owes for the round.');
  }

  const next: Contribution = {
    id,
    roundIndex,
    memberId,
    amountKobo: amountKobo as Kobo,
    paidAt,
  };
  return ok({
    circleId: ledger.circleId,
    contributions: [...ledger.contributions, next],
    payouts: [...ledger.payouts],
  });
}

function koboFromSafeNumber(n: number): Kobo {
  return n as Kobo;
}

export interface RecordPayoutCommand {
  id: string;
  roundIndex: number;
  paidAt: string;
}

/**
 * Pays out the current round and returns a new ledger. The recipient is members[roundIndex]
 * and the amount is the pot; the caller sets neither. Inputs are never mutated and nothing throws.
 * Check order from design.md: round range, cycle complete, already paid out,
 * not current round, round not full, duplicate id.
 */
export function recordPayout(
  circle: Circle,
  ledger: Ledger,
  cmd: RecordPayoutCommand,
): CircleResult<Ledger> {
  const { id, roundIndex, paidAt } = cmd;

  // 1. Round range.
  if (!Number.isInteger(roundIndex) || roundIndex < 0 || roundIndex > circle.members.length - 1) {
    return err('INVALID_ROUND', 'That round does not exist in this circle.');
  }

  // 2. Cycle complete.
  const current = currentRoundIndex(circle, ledger);
  if (current === null) {
    return err('CYCLE_COMPLETE', 'Every round has been paid out.');
  }

  // 3. Already paid out.
  if (ledger.payouts.some((p) => p.roundIndex === roundIndex)) {
    return err('ALREADY_PAID_OUT', 'That round has already been paid out.');
  }

  // 4. Only the current round can be paid out.
  if (roundIndex !== current) {
    return err('NOT_CURRENT_ROUND', 'Only the current round can be paid out.');
  }

  // 5. The round must hold exactly the pot.
  const pot = mulKobo(circle.contributionKobo, circle.members.length);
  if (!pot.ok) {
    return err('INVALID_AMOUNT', 'The pot is too big to keep safely.');
  }
  let collected = koboFromSafeNumber(0);
  for (const c of ledger.contributions) {
    if (c.roundIndex === roundIndex) {
      const sum = addKobo(collected, c.amountKobo);
      if (!sum.ok) return err('INVALID_AMOUNT', 'The ledger holds an amount that cannot be added.');
      collected = sum.value;
    }
  }
  if (collected !== pot.value) {
    return err('ROUND_NOT_FULL', 'This round has not collected the full pot.');
  }

  // 6. Ids are unique across contributions and payouts.
  if (
    ledger.contributions.some((c) => c.id === id) ||
    ledger.payouts.some((p) => p.id === id)
  ) {
    return err('DUPLICATE_ID', 'That id has already been used.');
  }

  const recipient = circle.members[roundIndex] as Member;
  const next: Payout = {
    id,
    roundIndex,
    recipientId: recipient.id,
    amountKobo: pot.value,
    paidAt,
  };
  return ok({
    circleId: ledger.circleId,
    contributions: [...ledger.contributions],
    payouts: [...ledger.payouts, next],
  });
}

export type MemberRoundStatus = 'paid' | 'part' | 'unpaid';

export interface MemberRoundSummary {
  memberId: string;
  paidKobo: Kobo;
  owedKobo: Kobo;
  status: MemberRoundStatus;
}

export interface RoundSummary {
  recipient: Member;
  expectedKobo: Kobo;
  collectedKobo: Kobo;
  remainingKobo: Kobo;
  members: MemberRoundSummary[];
  paidOut: boolean;
}

function statusFor(paid: number, contribution: number): MemberRoundStatus {
  if (paid === contribution) return 'paid';
  return paid > 0 && paid < contribution ? 'part' : 'unpaid';
}

/**
 * Per-member and whole-round figures for one round. Members follow circle order.
 * INVALID_ROUND for a round outside the circle. INVALID_AMOUNT when the ledger is corrupt
 * (an unsafe sum, or a member or round over its limit). Never throws.
 */
export function roundSummary(
  circle: Circle,
  ledger: Ledger,
  roundIndex: number,
): CircleResult<RoundSummary> {
  if (!Number.isInteger(roundIndex) || roundIndex < 0 || roundIndex > circle.members.length - 1) {
    return err('INVALID_ROUND', 'That round does not exist in this circle.');
  }
  const pot = mulKobo(circle.contributionKobo, circle.members.length);
  if (!pot.ok) {
    return err('INVALID_AMOUNT', 'The pot is too big to keep safely.');
  }

  const paidBy = new Map<string, Kobo>();
  let collected = koboFromSafeNumber(0);
  for (const c of ledger.contributions) {
    if (c.roundIndex !== roundIndex) continue;
    const total = addKobo(collected, c.amountKobo);
    if (!total.ok) return err('INVALID_AMOUNT', 'The ledger holds an amount that cannot be added.');
    collected = total.value;
    const member = addKobo(paidBy.get(c.memberId) ?? koboFromSafeNumber(0), c.amountKobo);
    if (!member.ok) return err('INVALID_AMOUNT', 'The ledger holds an amount that cannot be added.');
    paidBy.set(c.memberId, member.value);
  }

  const remaining = pot.value - collected;
  if (remaining < 0) {
    return err('INVALID_AMOUNT', 'This round holds more than the pot.');
  }

  const rows: MemberRoundSummary[] = [];
  for (const m of circle.members) {
    const paid = paidBy.get(m.id) ?? koboFromSafeNumber(0);
    const owed = circle.contributionKobo - paid;
    if (owed < 0) {
      return err('INVALID_AMOUNT', 'A member has paid more than they owe for this round.');
    }
    rows.push({
      memberId: m.id,
      paidKobo: paid,
      owedKobo: koboFromSafeNumber(owed),
      status: statusFor(paid, circle.contributionKobo),
    });
  }

  return ok({
    recipient: circle.members[roundIndex] as Member,
    expectedKobo: pot.value,
    collectedKobo: collected,
    remainingKobo: koboFromSafeNumber(remaining),
    members: rows,
    paidOut: ledger.payouts.some((p) => p.roundIndex === roundIndex),
  });
}

/**
 * Members whose status for the current round is not "paid", in circle order.
 * Empty when the cycle is complete.
 */
export function behindMembers(circle: Circle, ledger: Ledger): Member[] {
  const current = currentRoundIndex(circle, ledger);
  if (current === null) return [];
  const paidBy = new Map<string, number>();
  for (const c of ledger.contributions) {
    if (c.roundIndex === current) {
      paidBy.set(c.memberId, (paidBy.get(c.memberId) ?? 0) + c.amountKobo);
    }
  }
  return circle.members.filter(
    (m) => statusFor(paidBy.get(m.id) ?? 0, circle.contributionKobo) !== 'paid',
  );
}

/** Total contributed minus total paid out. INVALID_AMOUNT when a sum is unsafe or negative. */
export function heldKobo(ledger: Ledger): CircleResult<Kobo> {
  let contributed = koboFromSafeNumber(0);
  for (const c of ledger.contributions) {
    const sum = addKobo(contributed, c.amountKobo);
    if (!sum.ok) return err('INVALID_AMOUNT', 'The ledger holds an amount that cannot be added.');
    contributed = sum.value;
  }
  let paidOut = koboFromSafeNumber(0);
  for (const p of ledger.payouts) {
    const sum = addKobo(paidOut, p.amountKobo);
    if (!sum.ok) return err('INVALID_AMOUNT', 'The ledger holds an amount that cannot be added.');
    paidOut = sum.value;
  }
  const held = contributed - paidOut;
  if (held < 0) {
    return err('INVALID_AMOUNT', 'The ledger has paid out more than it collected.');
  }
  return ok(koboFromSafeNumber(held));
}
