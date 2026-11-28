import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  MAX_KOBO,
  addKobo,
  formatKobo,
  koboFromInt,
  mulKobo,
  parseNairaToKobo,
  type Kobo,
} from './money';

function k(n: number): Kobo {
  const r = koboFromInt(n);
  if (!r.ok) throw new Error(r.error.message);
  return r.value;
}

const RUNS = { numRuns: 200 };
const koboArb = fc.integer({ min: 0, max: MAX_KOBO }).map(k);

describe('parseNairaToKobo', () => {
  it.each([
    ['1500', 150000],
    ['1,500', 150000],
    ['1500.5', 150050],
    ['1500.50', 150050],
    ['₦1,500', 150000],
    ['₦1,500.50', 150050],
    ['0', 0],
    ['10000000', MAX_KOBO],
  ])('accepts %s', (input, expected) => {
    const r = parseNairaToKobo(input);
    expect(r).toEqual({ ok: true, value: expected });
  });

  it.each([
    '',
    '   ',
    '₦',
    '-5',
    '₦-5',
    '1500.505',
    'NaN',
    '1e3',
    '1E3',
    'abc',
    '1500.',
    '1,50',
    '10000000.01',
    '99999999999999999999',
  ])('rejects %j', (input) => {
    expect(parseNairaToKobo(input).ok).toBe(false);
  });
});

describe('formatKobo', () => {
  it('shows whole naira without .00', () => {
    expect(formatKobo(k(150000))).toBe('₦1,500');
    expect(formatKobo(k(0))).toBe('₦0');
  });
  it('shows kobo otherwise', () => {
    expect(formatKobo(k(150050))).toBe('₦1,500.50');
    expect(formatKobo(k(5))).toBe('₦0.05');
  });
});

describe('money properties', () => {
  it('format then parse gives the same kobo', () => {
    fc.assert(
      fc.property(koboArb, (v) => {
        expect(parseNairaToKobo(formatKobo(v))).toEqual({ ok: true, value: v });
      }),
      RUNS,
    );
  });

  it('addKobo is commutative', () => {
    fc.assert(
      fc.property(koboArb, koboArb, (a, b) => {
        expect(addKobo(a, b)).toEqual(addKobo(b, a));
      }),
      RUNS,
    );
  });

  it('no function returns a float or NaN', () => {
    fc.assert(
      fc.property(fc.string(), fc.double({ noNaN: false }), koboArb, koboArb, (s, x, a, b) => {
        const results = [
          parseNairaToKobo(s),
          koboFromInt(x),
          addKobo(a, b),
          mulKobo(a, Math.abs(Math.trunc(x)) % 1000),
          mulKobo(a, x),
        ];
        for (const r of results) {
          if (r.ok) {
            expect(Number.isSafeInteger(r.value)).toBe(true);
            expect(Number.isNaN(r.value)).toBe(false);
          }
        }
        expect(formatKobo(a)).not.toMatch(/NaN|undefined/);
      }),
      RUNS,
    );
  });

  it('parse never returns a float for any string', () => {
    fc.assert(
      fc.property(fc.stringMatching(/^₦?[-\d,.eE ]{0,16}$/), (s) => {
        const r = parseNairaToKobo(s);
        if (r.ok) expect(Number.isSafeInteger(r.value)).toBe(true);
      }),
      RUNS,
    );
  });
});

describe('addKobo and mulKobo', () => {
  it('add works', () => {
    expect(addKobo(k(100), k(250))).toEqual({ ok: true, value: 350 });
  });
  it('mul works', () => {
    expect(mulKobo(k(100), 5)).toEqual({ ok: true, value: 500 });
  });
  it('mul rejects fractions and negatives', () => {
    expect(mulKobo(k(100), 1.5).ok).toBe(false);
    expect(mulKobo(k(100), -1).ok).toBe(false);
  });
  it('mul rejects unsafe results', () => {
    expect(mulKobo(k(MAX_KOBO), Number.MAX_SAFE_INTEGER).ok).toBe(false);
  });
});