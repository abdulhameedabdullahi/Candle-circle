import { koboFromInt, MAX_KOBO, mulKobo, type Kobo } from './money';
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
