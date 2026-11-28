import { describe, expect, it } from 'vitest';
import source from './circle.ts?raw';
import {
  createCircle,
  newLedger,
  orderByDraw,
  recordContribution,
  recordPayout,
  type Circle,
  type CircleErrorCode,
  type CircleResult,
  type Ledger,
} from './circle';

// One example per error code. Requirements 1.2, 2.2 to 2.5, 3.2, 5.2 to 5.7, 6.2, 6.3, 6.5.

const PAID_AT = '2025-01-01T00:00:00.000Z';
const CONTRIBUTION = 1000;

function unwrap<T>(result: CircleResult<T>): T {
  if (!result.ok) throw new Error(`Setup failed with ${result.error.code}`);
  return result.value;
}

function validInput(overrides: Partial<Parameters<typeof createCircle>[0]> = {}) {
  return {
    id: 'c1',
    name: 'Friends',
    contributionKobo: CONTRIBUTION,
    memberNames: ['Ada', 'Bola', 'Chi'],
    memberIds: ['m0', 'm1', 'm2'],
    ...overrides,
  };
}

function makeCircle(): Circle {
  return unwrap(createCircle(validInput()));
}

let idCounter = 0;
function nextId(): string {
  idCounter += 1;
  return `id-${idCounter}`;
}

/** Every member pays in full for the round, then the round is paid out. */
function payOutRound(circle: Circle, start: Ledger, roundIndex: number): Ledger {
  let ledger = start;
  for (const member of circle.members) {
    ledger = unwrap(
      recordContribution(circle, ledger, {
        id: nextId(),
        roundIndex,
        memberId: member.id,
        amountKobo: CONTRIBUTION,
        paidAt: PAID_AT,
      }),
    );
  }
  return unwrap(recordPayout(circle, ledger, { id: nextId(), roundIndex, paidAt: PAID_AT }));
}

function contribute(
  circle: Circle,
  ledger: Ledger,
  overrides: Partial<Parameters<typeof recordContribution>[2]> = {},
) {
  return recordContribution(circle, ledger, {
    id: nextId(),
    roundIndex: 0,
    memberId: 'm0',
    amountKobo: 100,
    paidAt: PAID_AT,
    ...overrides,
  });
}

// Record<CircleErrorCode, ...> makes the compiler reject a table that misses a code.
const examples: Record<CircleErrorCode, () => CircleResult<unknown>> = {
  INVALID_NAME: () => createCircle(validInput({ name: '  \u0007  ' })),
  INVALID_AMOUNT: () => createCircle(validInput({ contributionKobo: 0 })),
  TOO_FEW_MEMBERS: () => createCircle(validInput({ memberNames: ['Ada'], memberIds: ['m0'] })),
  TOO_MANY_MEMBERS: () => {
    const ids = Array.from({ length: 31 }, (_, i) => `m${i}`);
    const names = Array.from({ length: 31 }, (_, i) => `Member ${i}`);
    return createCircle(validInput({ memberNames: names, memberIds: ids }));
  },
  DUPLICATE_MEMBER: () =>
    createCircle(validInput({ memberNames: ['Ada', 'Bola', ' ada '] })),
  ID_COUNT_MISMATCH: () => createCircle(validInput({ memberIds: ['m0', 'm1'] })),
  NOT_ENOUGH_RANDOMS: () => orderByDraw(makeCircle().members, [0.5]),
  UNKNOWN_MEMBER: () => {
    const circle = makeCircle();
    return contribute(circle, newLedger(circle.id), { memberId: 'nobody' });
  },
  INVALID_ROUND: () => {
    const circle = makeCircle();
    return contribute(circle, newLedger(circle.id), { roundIndex: 3 });
  },
  FUTURE_ROUND: () => {
    const circle = makeCircle();
    return contribute(circle, newLedger(circle.id), { roundIndex: 1 });
  },
  ROUND_CLOSED: () => {
    const circle = makeCircle();
    const ledger = payOutRound(circle, newLedger(circle.id), 0);
    return contribute(circle, ledger, { roundIndex: 0 });
  },
  OVERPAYMENT: () => {
    const circle = makeCircle();
    return contribute(circle, newLedger(circle.id), { amountKobo: CONTRIBUTION + 1 });
  },
  NOT_CURRENT_ROUND: () => {
    const circle = makeCircle();
    return recordPayout(circle, newLedger(circle.id), { id: nextId(), roundIndex: 1, paidAt: PAID_AT });
  },
  ROUND_NOT_FULL: () => {
    const circle = makeCircle();
    return recordPayout(circle, newLedger(circle.id), { id: nextId(), roundIndex: 0, paidAt: PAID_AT });
  },
  ALREADY_PAID_OUT: () => {
    const circle = makeCircle();
    const ledger = payOutRound(circle, newLedger(circle.id), 0);
    return recordPayout(circle, ledger, { id: nextId(), roundIndex: 0, paidAt: PAID_AT });
  },
  DUPLICATE_ID: () => {
    const circle = makeCircle();
    const first = unwrap(contribute(circle, newLedger(circle.id), { id: 'same' }));
    return contribute(circle, first, { id: 'same' });
  },
  CYCLE_COMPLETE: () => {
    const circle = makeCircle();
    let ledger = newLedger(circle.id);
    for (let round = 0; round < circle.members.length; round++) {
      ledger = payOutRound(circle, ledger, round);
    }
    return contribute(circle, ledger, { roundIndex: 0 });
  },
};

describe('error code examples', () => {
  it('has an example for every code in CircleErrorCode', () => {
    const union = /export type CircleErrorCode =([\s\S]*?);/.exec(source);
    expect(union).not.toBeNull();
    const declared = [...(union?.[1] ?? '').matchAll(/'([A-Z_]+)'/g)].map((m) => m[1]);
    expect(declared).toHaveLength(17);
    expect(Object.keys(examples).sort()).toEqual([...declared].sort());
  });

  it.each(Object.keys(examples) as CircleErrorCode[])('%s', (code) => {
    const result = examples[code]();
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe(code);
  });
});
