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
  validNameArb,
} from '../test/arbitraries';
import { MAX_KOBO } from './money';
import { createCircle, orderByDraw, sanitiseName, type CircleErrorCode, type CreateCircleInput } from './circle';

const FORBIDDEN = /[\u0000-\u001F\u007F\u202A-\u202E\u2066-\u2069]/;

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
