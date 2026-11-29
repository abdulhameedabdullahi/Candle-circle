import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  MAX_NAME_CODE_POINTS,
  MAX_MEMBERS,
  PROPERTY_OPTIONS,
  anyNameArb,
  memberCountArb,
  membersArb,
  randomsArb,
  uniqueIdsArb,
  validMembersArb,
  validNameArb,
} from '../test/arbitraries';
import { deepFreeze } from '../test/freeze';
import { MAX_KOBO } from './money';
import {
  behindMembers,
  createCircle,
  currentRoundIndex,
  cycleProgress,
  heldKobo,
  newLedger,
  orderByDraw,
  recordContribution,
  recordPayout,
  roundSummary,
  sanitiseName,
  type Circle,
  type CircleErrorCode,
  type CreateCircleInput,
  type Ledger,
} from './circle';

const FORBIDDEN = /[\u0000-\u001F\u007F\u202A-\u202E\u2066-\u2069]/;

// **Validates: Requirements 1.1, 1.3**
describe('P1: sanitiseName', () => {
  it('is idempotent', () => {
    fc.assert(
      fc.property(anyNameArb, (raw) => {
        const once = sanitiseName(raw);
        expect(sanitiseName(once)).toBe(once);
      }),
      PROPERTY_OPTIONS,
    );
  });

  it('removes control and bidi characters', () => {
    fc.assert(
      fc.property(anyNameArb, (raw) => {
        expect(FORBIDDEN.test(sanitiseName(raw))).toBe(false);
      }),
      PROPERTY_OPTIONS,
    );
  });

  it('keeps at most 40 code points', () => {
    fc.assert(
      fc.property(anyNameArb, (raw) => {
        expect(Array.from(sanitiseName(raw)).length).toBeLessThanOrEqual(MAX_NAME_CODE_POINTS);
      }),
      PROPERTY_OPTIONS,
    );
  });
});

/** Valid inputs: 2 to 30 members, names distinct after sanitising and lower-casing. */
const validInputArb: fc.Arbitrary<CreateCircleInput> = memberCountArb.chain((count) =>
  fc
    .record({
      id: fc.uuid(),
      name: validNameArb,
      contributionKobo: fc.integer({ min: 1, max: MAX_KOBO }),
      memberNames: fc.uniqueArray(validNameArb, {
        minLength: count,
        maxLength: count,
        selector: (n) => sanitiseName(n).toLowerCase(),
      }),
      memberIds: uniqueIdsArb(count),
    }),
);

// **Validates: Requirements 1.2, 2.1, 2.2, 2.3, 2.4, 2.5, 2.6**
describe('P2: createCircle', () => {
  it('keeps member order and ids unique for valid input', () => {
    fc.assert(
      fc.property(validInputArb, (input) => {
        const r = createCircle(input);
        expect(r.ok).toBe(true);
        if (!r.ok) return;
        const { members } = r.value;
        expect(members.map((m) => m.id)).toEqual([...input.memberIds]);
        expect(members.map((m) => m.name)).toEqual(input.memberNames.map(sanitiseName));
        expect(new Set(members.map((m) => m.id)).size).toBe(members.length);
        expect(r.value.name).toBe(sanitiseName(input.name));
        expect(r.value.contributionKobo).toBe(input.contributionKobo);
      }),
      PROPERTY_OPTIONS,
    );
  });

  /** Applies one fault to a valid input and names the code the design check order expects. */
  const faultArb: fc.Arbitrary<[CreateCircleInput, CircleErrorCode]> = fc
    .tuple(
      validInputArb,
      fc.constantFrom(
        'amount',
        'few',
        'many',
        'idcount',
        'dupid',
        'circleName',
        'memberName',
        'dupMember',
      ),
      // Names that sanitise to empty under 1.1 (U+200E is NOT stripped by the spec, so it is excluded).
      fc.constantFrom('', ' ', '\u202e\u2066', '\u0000', '\t\n', '\u00a0\u3000'),
      fc.nat(),
      fc.nat(),
      fc.oneof(
        fc.constantFrom(0, -1, 1.5, Number.NaN, Infinity, MAX_KOBO + 1, Number.MAX_SAFE_INTEGER + 2),
        fc.integer({ min: -1_000_000, max: 0 }),
      ),
    )
    .map(([base, fault, emptyName, a, b, badAmount]): [CreateCircleInput, CircleErrorCode] => {
      const n = base.memberNames.length;
      switch (fault) {
        case 'amount':
          return [{ ...base, contributionKobo: badAmount }, 'INVALID_AMOUNT'];
        case 'few': {
          const keep = a % 2; // 0 or 1 member
          return [
            { ...base, memberNames: base.memberNames.slice(0, keep), memberIds: base.memberIds.slice(0, keep) },
            'TOO_FEW_MEMBERS',
          ];
        }
        case 'many': {
          const total = MAX_MEMBERS + 1 + (a % 10);
          const names = Array.from({ length: total }, (_, i) => `Member${i}x`);
          const ids = Array.from({ length: total }, (_, i) => `id-${i}`);
          return [{ ...base, memberNames: names, memberIds: ids }, 'TOO_MANY_MEMBERS'];
        }
        case 'idcount': {
          const delta = n > 2 && a % 2 === 0 ? -1 : 1;
          const ids =
            delta === -1
              ? base.memberIds.slice(0, n - 1)
              : [...base.memberIds, `extra-${b}`];
          return [{ ...base, memberIds: ids }, 'ID_COUNT_MISMATCH'];
        }
        case 'dupid': {
          const ids = [...base.memberIds];
          const i = a % n;
          const j = (i + 1 + (b % (n - 1))) % n;
          ids[j] = ids[i] as string;
          return [{ ...base, memberIds: ids }, 'DUPLICATE_ID'];
        }
        case 'circleName':
          return [{ ...base, name: emptyName }, 'INVALID_NAME'];
        case 'memberName': {
          const names = [...base.memberNames];
          names[a % n] = emptyName;
          return [{ ...base, memberNames: names }, 'INVALID_NAME'];
        }
        default: {
          const names = [...base.memberNames];
          const i = a % n;
          const j = (i + 1 + (b % (n - 1))) % n;
          // Same name after sanitise + lower-casing, differing in case and padding.
          names[j] = `  ${(names[i] as string).toLowerCase()} `;
          return [{ ...base, memberNames: names }, 'DUPLICATE_MEMBER'];
        }
      }
    });

  it('returns the matching code for each single-fault input', () => {
    fc.assert(
      fc.property(faultArb, ([input, code]) => {
        const r = createCircle(input);
        expect(r.ok).toBe(false);
        if (!r.ok) expect(r.error.code).toBe(code);
      }),
      PROPERTY_OPTIONS,
    );
  });
});

function snapshot<T>(value: T): T {
  return structuredClone(value);
}

function deepFreezeMembers<T extends { id: string; name: string }>(members: T[]): T[] {
  members.forEach((m) => Object.freeze(m));
  return Object.freeze(members) as T[];
}

// **Validates: Requirements 3.1, 3.3**
describe('P3: orderByDraw', () => {
  const drawArb = membersArb.chain((members) =>
    randomsArb(members.length - 1).map((randoms) => ({ members, randoms })),
  );

  it('returns a permutation of the input', () => {
    fc.assert(
      fc.property(drawArb, ({ members, randoms }) => {
        const r = orderByDraw(members, randoms);
        expect(r.ok).toBe(true);
        if (!r.ok) return;
        expect(r.value).toHaveLength(members.length);
        expect([...r.value.map((m) => m.id)].sort()).toEqual([...members.map((m) => m.id)].sort());
      }),
      PROPERTY_OPTIONS,
    );
  });

  it('never mutates its input, including frozen input', () => {
    fc.assert(
      fc.property(drawArb, ({ members, randoms }) => {
        const before = snapshot(members);
        const randomsBefore = [...randoms];
        const r1 = orderByDraw(members, randoms);
        expect(members).toEqual(before);
        expect(randoms).toEqual(randomsBefore);

        const frozen = deepFreezeMembers(snapshot(members));
        const frozenRandoms = Object.freeze([...randoms]);
        const r2 = orderByDraw(frozen, frozenRandoms);
        expect(frozen).toEqual(before);
        expect(r2).toEqual(r1);
      }),
      PROPERTY_OPTIONS,
    );
  });
});

// ---------------------------------------------------------------------------
// Ledger helpers for P5 to P7
// ---------------------------------------------------------------------------

const PAID_AT = '2025-01-01T00:00:00.000Z';

/** A valid circle: 2 to 30 members, contribution of 1 to 1_000_000_000 kobo. */
const circleArb: fc.Arbitrary<Circle> = fc
  .tuple(validMembersArb, fc.integer({ min: 1, max: MAX_KOBO }), fc.uuid())
  .map(([members, contributionKobo, id]) => {
    const r = createCircle({
      id,
      name: 'Test circle',
      contributionKobo,
      memberNames: members.map((m) => m.name),
      memberIds: members.map((m) => m.id),
    });
    if (!r.ok) throw new Error(`generator built an invalid circle: ${r.error.code}`);
    return r.value;
  });

/** A valid circle with 2 to 8 members. P5 plays every round, so it uses fewer members than circleArb. */
const smallCircleArb: fc.Arbitrary<Circle> = fc.integer({ min: 2, max: 8 }).chain((count) =>
  fc
    .tuple(
      uniqueIdsArb(count),
      fc.uniqueArray(validNameArb, {
        minLength: count,
        maxLength: count,
        selector: (n) => sanitiseName(n).toLowerCase(),
      }),
      fc.integer({ min: 1, max: MAX_KOBO }),
      fc.uuid(),
    )
    .map(([ids, names, contributionKobo, id]) => {
      const r = createCircle({
        id,
        name: 'Test circle',
        contributionKobo,
        memberNames: names,
        memberIds: ids,
      });
      if (!r.ok) throw new Error(`generator built an invalid circle: ${r.error.code}`);
      return r.value;
    }),
);

/** Unwraps an ok result or fails the test with the error code. */
function must<T>(r: { ok: true; value: T } | { ok: false; error: { code: string } }): T {
  if (!r.ok) throw new Error(`unexpected error ${r.error.code}`);
  return r.value;
}

/**
 * Every member pays the full contribution for `round` (split in two parts when `splits` says so),
 * then the payout is recorded. Ids come from `counter`.
 */
function playRound(
  circle: Circle,
  start: Ledger,
  round: number,
  splits: readonly number[],
  counter: { n: number },
): Ledger {
  let ledger = start;
  circle.members.forEach((m, i) => {
    const c = circle.contributionKobo;
    const s = splits[i] ?? 0;
    const first = c > 1 && s % 2 === 1 ? 1 + (s % (c - 1)) : c;
    const parts = first === c ? [c] : [first, c - first];
    for (const amountKobo of parts) {
      ledger = must(
        recordContribution(circle, ledger, {
          id: `c-${counter.n++}`,
          roundIndex: round,
          memberId: m.id,
          amountKobo,
          paidAt: PAID_AT,
        }),
      );
    }
  });
  return must(recordPayout(circle, ledger, { id: `p-${counter.n++}`, roundIndex: round, paidAt: PAID_AT }));
}

const splitsArb = fc.array(fc.nat(), { minLength: 30, maxLength: 30 });

// **Validates: Requirements 4.2, 4.3, 6.4, 7.2, 7.3**
describe('P5: full cycle', () => {
  it('pays every member once, holds nothing and completes', () => {
    fc.assert(
      fc.property(smallCircleArb, splitsArb, (circle, splits) => {
        const n = circle.members.length;
        const pot = circle.contributionKobo * n;
        const counter = { n: 0 };
        let ledger = newLedger(circle.id);

        for (let round = 0; round < n; round++) {
          expect(currentRoundIndex(circle, ledger)).toBe(round);
          ledger = playRound(circle, ledger, round, splits, counter);
        }

        expect(ledger.payouts.map((p) => p.recipientId)).toEqual(circle.members.map((m) => m.id));
        expect(new Set(ledger.payouts.map((p) => p.recipientId)).size).toBe(n);
        expect(ledger.payouts.every((p) => p.amountKobo === pot)).toBe(true);
        expect(ledger.payouts.map((p) => p.roundIndex)).toEqual(circle.members.map((_, i) => i));
        expect(must(heldKobo(ledger))).toBe(0);
        expect(currentRoundIndex(circle, ledger)).toBeNull();
        expect(cycleProgress(circle, ledger)).toEqual({ roundsPaidOut: n, totalRounds: n, complete: true });
        expect(behindMembers(circle, ledger)).toEqual([]);
      }),
      PROPERTY_OPTIONS,
    );
  }, 30000);
});

// **Validates: Requirements 5.6, 5.8**
describe('P6: overpayment', () => {
  it('rejects any contribution that pushes a member over the contribution and leaves the ledger unchanged', () => {
    fc.assert(
      fc.property(
        circleArb,
        splitsArb,
        fc.nat(),
        fc.nat(),
        fc.nat(),
        fc.nat(),
        (circle, splits, roundsDone, memberPick, firstPick, extraPick) => {
          const n = circle.members.length;
          const c = circle.contributionKobo;
          const counter = { n: 0 };
          let ledger = newLedger(circle.id);
          const done = roundsDone % n; // leaves at least one open round
          for (let round = 0; round < done; round++) ledger = playRound(circle, ledger, round, splits, counter);

          const member = circle.members[memberPick % n]!;
          const first = 1 + (firstPick % c); // 1..c, may already fill the contribution
          ledger = must(
            recordContribution(circle, ledger, {
              id: `c-${counter.n++}`,
              roundIndex: done,
              memberId: member.id,
              amountKobo: first,
              paidAt: PAID_AT,
            }),
          );

          const remaining = c - first;
          // Smallest overshoot is remaining + 1; allow a wide range above it, still safe integers.
          const amountKobo = remaining + 1 + (extraPick % (2 * MAX_KOBO));
          const before = structuredClone(ledger);
          const r = recordContribution(circle, ledger, {
            id: `c-${counter.n++}`,
            roundIndex: done,
            memberId: member.id,
            amountKobo,
            paidAt: PAID_AT,
          });

          expect(r.ok).toBe(false);
          if (!r.ok) expect(r.error.code).toBe('OVERPAYMENT');
          expect(ledger).toEqual(before);
        },
      ),
      PROPERTY_OPTIONS,
    );
  });
});

// **Validates: Requirements 5.1, 6.1, 7.1, 7.2, 7.3**
describe('P7: frozen inputs and repeat calls', () => {
  const probeArb = fc.record({
    circle: circleArb,
    splits: splitsArb,
    roundsDone: fc.nat(),
    partial: fc.array(fc.tuple(fc.nat(), fc.nat()), { maxLength: 6 }),
    roundPick: fc.integer({ min: -2, max: 32 }),
    amount: fc.oneof(fc.integer({ min: -5, max: 5 }), fc.integer({ min: 1, max: 2 * MAX_KOBO })),
    memberPick: fc.nat(),
    unknownMember: fc.boolean(),
    reuseId: fc.boolean(),
  });

  it('gives deep-equal results on repeat calls, never throws, and never mutates frozen inputs', () => {
    fc.assert(
      fc.property(probeArb, (p) => {
        const { circle } = p;
        const n = circle.members.length;
        const counter = { n: 0 };
        let ledger = newLedger(circle.id);
        const done = p.roundsDone % (n + 1); // 0..n, so completed cycles are covered
        for (let round = 0; round < done; round++) ledger = playRound(circle, ledger, round, p.splits, counter);
        if (done < n) {
          for (const [mi, amt] of p.partial) {
            const r = recordContribution(circle, ledger, {
              id: `c-${counter.n++}`,
              roundIndex: done,
              memberId: circle.members[mi % n]!.id,
              amountKobo: 1 + (amt % Math.max(1, circle.contributionKobo - 1)),
              paidAt: PAID_AT,
            });
            if (r.ok) ledger = r.value; // overpayments are simply skipped
          }
        }

        deepFreeze(circle);
        deepFreeze(ledger);
        const circleBefore = structuredClone(circle);
        const ledgerBefore = structuredClone(ledger);

        const usedId = ledger.contributions[0]?.id ?? 'c-0';
        const contributionCmd = deepFreeze({
          id: p.reuseId ? usedId : `new-${counter.n}`,
          roundIndex: p.roundPick,
          memberId: p.unknownMember ? 'nobody' : circle.members[p.memberPick % n]!.id,
          amountKobo: p.amount,
          paidAt: PAID_AT,
        });
        const payoutCmd = deepFreeze({
          id: p.reuseId ? usedId : `newp-${counter.n}`,
          roundIndex: p.roundPick,
          paidAt: PAID_AT,
        });

        const calls: Array<() => unknown> = [
          () => currentRoundIndex(circle, ledger),
          () => cycleProgress(circle, ledger),
          () => recordContribution(circle, ledger, contributionCmd),
          () => recordPayout(circle, ledger, payoutCmd),
          () => roundSummary(circle, ledger, p.roundPick),
          () => behindMembers(circle, ledger),
          () => heldKobo(ledger),
        ];
        for (const call of calls) {
          const first = call();
          const second = call();
          expect(second).toEqual(first);
        }

        expect(circle).toEqual(circleBefore);
        expect(ledger).toEqual(ledgerBefore);
      }),
      PROPERTY_OPTIONS,
    );
  });
});
