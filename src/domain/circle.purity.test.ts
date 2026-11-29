import { describe, expect, it } from 'vitest';
import source from './circle.ts?raw';

// Requirement 8.1: circle.ts must stay pure.

// Remove comments so prose such as "never throws" is not mistaken for code.
// Comment markers inside string literals are not a concern for this file; the
// sanity test below guards against the stripper eating real code.
function stripComments(text: string): string {
  return text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:\\])\/\/.*$/gm, '$1');
}

const code = stripComments(source);

const forbidden: Array<[string, RegExp]> = [
  ['Date (clock)', /\bDate\b/],
  ['Math.random', /\bMath\s*\.\s*random\b/],
  ['performance', /\bperformance\b/],
  ['document (DOM)', /\bdocument\b/],
  ['window (DOM)', /\bwindow\b/],
  ['localStorage', /\blocalStorage\b/],
  ['sessionStorage', /\bsessionStorage\b/],
  ['indexedDB', /\bindexedDB\b/],
  ['throw', /\bthrow\b/],
  ['react import', /\bfrom\s+['"]react(\/[^'"]*)?['"]|\brequire\(\s*['"]react|\bimport\(\s*['"]react/],
];

/** Names of the forbidden patterns found in `text` after comments are removed. */
function scan(text: string): string[] {
  const stripped = stripComments(text);
  return forbidden.filter(([, pattern]) => pattern.test(stripped)).map(([name]) => name);
}

// **Validates: Requirements 8.1**
describe('circle.ts purity (requirement 8.1)', () => {
  it('the scan sees the real source', () => {
    expect(code).toContain('export function createCircle');
  });

  it('the scan fails on a source that uses Math.random', () => {
    const impure = [
      'export function pick(members: string[]): string {',
      '  return members[Math.floor(Math.random() * members.length)] ?? "";',
      '}',
    ].join('\n');
    expect(scan(impure)).toContain('Math.random');
  });

  it.each(forbidden)('contains no %s', (_name, pattern) => {
    expect(code).not.toMatch(pattern);
  });
});
