import fc from 'fast-check';
import { MAX_KOBO, koboFromInt, type Kobo } from '../domain/money';
import { sanitiseName, type Member } from '../domain/circle';

/** Shared fast-check options. Every property test uses this (at least 100 runs). */
export const PROPERTY_OPTIONS: fc.Parameters<unknown> = { numRuns: 200 };

export const MIN_MEMBERS = 2;
export const MAX_MEMBERS = 30;
export const MAX_NAME_CODE_POINTS = 40;

const CONTROL_CHARS = ['\u0000', '\u0007', '\t', '\n', '\r', '\u001b', '\u007f', '\u0085'];
const BIDI_CHARS = ['\u200e', '\u200f', '\u202a', '\u202b', '\u202c', '\u202d', '\u202e', '\u2066', '\u2067', '\u2068', '\u2069'];
const SPACE_CHARS = [' ', '  ', '\u00a0', '\u2003', '\u3000', '   '];
const COMBINING_PAIRS = ['e\u0301', '\u00e9', 'a\u030a', '\u00e5', 'n\u0303'];
const EMOJI = ['😀', '🕯️', '👨‍👩‍👧', '🇳🇬'];

/** Mix of plain, unicode, emoji, combining, bidi, control and whitespace pieces. */
const namePiece = fc.oneof(
  { weight: 5, arbitrary: fc.string({ unit: 'grapheme-ascii', maxLength: 8 }) },
  { weight: 3, arbitrary: fc.string({ unit: 'binary', maxLength: 6 }) },
  { weight: 2, arbitrary: fc.constantFrom(...EMOJI) },
  { weight: 2, arbitrary: fc.constantFrom(...COMBINING_PAIRS) },
  { weight: 2, arbitrary: fc.constantFrom(...BIDI_CHARS) },
  { weight: 2, arbitrary: fc.constantFrom(...CONTROL_CHARS) },
  { weight: 3, arbitrary: fc.constantFrom(...SPACE_CHARS) },
);

/** Unicode-heavy names, possibly empty or whitespace only. */
export const unicodeNameArb: fc.Arbitrary<string> = fc
  .array(namePiece, { maxLength: 12 })
  .map((pieces) => pieces.join(''));

export const emptyNameArb: fc.Arbitrary<string> = fc.constantFrom(
  '',
  ' ',
  '   ',
  '\t\n',
  '\u202e\u2066',
  '\u0000',
  '\u00a0\u3000',
);

/** Names well over 40 code points (41 to 300), with emoji so code points differ from UTF-16 units. */
export const veryLongNameArb: fc.Arbitrary<string> = fc
  .array(fc.oneof(fc.constantFrom('a', 'b', ' ', 'é', ...EMOJI), namePiece), {
    minLength: MAX_NAME_CODE_POINTS + 1,
    maxLength: 300,
  })
  .map((pieces) => pieces.join(''));

/** Any name: mostly unicode, sometimes empty, sometimes very long. */
export const anyNameArb: fc.Arbitrary<string> = fc.oneof(
  { weight: 6, arbitrary: unicodeNameArb },
  { weight: 1, arbitrary: emptyNameArb },
  { weight: 2, arbitrary: veryLongNameArb },
);

/** A name that survives sanitising: starts and ends with a plain letter. */
export const validNameArb: fc.Arbitrary<string> = fc
  .tuple(
    fc.constantFrom('A', 'b', 'Ö', 'ß', '李', 'Ж'),
    fc.string({ unit: 'grapheme-ascii', maxLength: 10 }),
    fc.constantFrom('z', 'Q', 'é', '3'),
  )
  .map(([a, mid, z]) => `${a}${mid}${z}`);

/** Contribution in kobo, 1 to 1_000_000_000, with edges favoured. */
export const contributionArb: fc.Arbitrary<Kobo> = fc
  .oneof(
    { weight: 1, arbitrary: fc.constantFrom(1, 2, 100, MAX_KOBO - 1, MAX_KOBO) },
    { weight: 4, arbitrary: fc.integer({ min: 1, max: MAX_KOBO }) },
  )
  .map((n) => {
    const r = koboFromInt(n);
    if (!r.ok) throw new Error(r.error.message);
    return r.value;
  });

export const memberCountArb: fc.Arbitrary<number> = fc.integer({
  min: MIN_MEMBERS,
  max: MAX_MEMBERS,
});

/** Exactly `count` unique ids. */
export function uniqueIdsArb(count: number): fc.Arbitrary<string[]> {
  return fc.uniqueArray(fc.uuid(), { minLength: count, maxLength: count });
}

/** 2 to 30 members with unique ids. Names are arbitrary and may repeat or be invalid. */
export const membersArb: fc.Arbitrary<Member[]> = memberCountArb.chain((count) =>
  fc
    .tuple(uniqueIdsArb(count), fc.array(anyNameArb, { minLength: count, maxLength: count }))
    .map(([ids, names]) => ids.map((id, i) => ({ id, name: names[i] ?? '' }))),
);

/** 2 to 30 members with unique ids and valid names, distinct after sanitising and lower-casing. */
export const validMembersArb: fc.Arbitrary<Member[]> = memberCountArb.chain((count) =>
  fc
    .tuple(
      uniqueIdsArb(count),
      fc.uniqueArray(validNameArb, {
        minLength: count,
        maxLength: count,
        selector: (n) => sanitiseName(n).toLowerCase(),
      }),
    )
    .map(([ids, names]) => ids.map((id, i) => ({ id, name: names[i] ?? '' }))),
);

/** Numbers in [0, 1) for orderByDraw. */
export const randomUnitArb: fc.Arbitrary<number> = fc.double({
  min: 0,
  max: 1,
  maxExcluded: true,
  noNaN: true,
});

/** At least `count` unit randoms (plus a few extra sometimes). */
export function randomsArb(count: number): fc.Arbitrary<number[]> {
  return fc.array(randomUnitArb, { minLength: count, maxLength: count + 3 });
}
