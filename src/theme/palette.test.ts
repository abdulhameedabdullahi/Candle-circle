import { describe, expect, it } from 'vitest';

// Vitest replaces CSS imports (even `?raw`) with an empty string, so read the
// files from disk. The project has no Node typings, so the module is typed here.
const nodeFs = 'node:fs';
const { readFileSync } = (await import(/* @vite-ignore */ nodeFs)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};
const themeCss = readFileSync(new URL('./theme.css', import.meta.url), 'utf8');
const baseCss = readFileSync(new URL('./base.css', import.meta.url), 'utf8');

/** Remove /* ... *\/ comments. */
function stripComments(css: string): string {
  return css.replace(/\/\*[\s\S]*?\*\//g, '');
}

/** Index of the `}` that closes the `{` at `open`, or -1. */
function findClose(css: string, open: number): number {
  let depth = 0;
  for (let i = open; i < css.length; i++) {
    if (css[i] === '{') depth++;
    else if (css[i] === '}') {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

/**
 * Reads declarations only from top-level `:root` blocks. Blocks that start
 * with `@` are skipped with everything nested inside them.
 */
export function parseRoot(css: string): Record<string, string> {
  const text = stripComments(css);
  const out: Record<string, string> = {};
  let pos = 0;
  while (pos < text.length) {
    const open = text.indexOf('{', pos);
    if (open === -1) break;
    const selector = text.slice(pos, open).trim();
    const close = findClose(text, open);
    if (close === -1) break;
    if (selector === ':root') {
      for (const decl of text.slice(open + 1, close).split(';')) {
        const colon = decl.indexOf(':');
        if (colon === -1) continue;
        out[decl.slice(0, colon).trim()] = decl.slice(colon + 1).trim();
      }
    }
    pos = close + 1;
  }
  return out;
}

function luminance(hex: string): number {
  const channels = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * channels[0]! + 0.7152 * channels[1]! + 0.0722 * channels[2]!;
}

function contrast(a: string, b: string): number {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** True when one rule sets `color: var(--fg)` and a background of `var(--bg)`. */
export function usesPair(css: string, fg: string, bg: string): boolean {
  const text = stripComments(css);
  const rules = text.matchAll(/[^{}]*\{([^{}]*)\}/g);
  for (const rule of rules) {
    const body = rule[1] ?? '';
    const hasFg = new RegExp(`(^|[;\\s])color\\s*:\\s*var\\(--${fg}\\)`).test(body);
    const hasBg = new RegExp(`(^|[;\\s])background(-color)?\\s*:\\s*var\\(--${bg}\\)`).test(body);
    if (hasFg && hasBg) return true;
  }
  return false;
}

describe('parseRoot', () => {
  it('reads declarations from a top-level :root', () => {
    expect(parseRoot(':root { --a: #111111; color-scheme: dark; }')).toEqual({
      '--a': '#111111',
      'color-scheme': 'dark',
    });
  });

  it('ignores a :root inside @media', () => {
    const css = ':root { --a: #111111; } @media (min-width: 1px) { :root { --a: #ffffff; --b: #222222; } }';
    expect(parseRoot(css)).toEqual({ '--a': '#111111' });
  });

  it('ignores comments and other selectors', () => {
    const css = '/* :root { --x: 1; } */ .a { --y: 2; } :root { --a: 3; }';
    expect(parseRoot(css)).toEqual({ '--a': '3' });
  });

  it('skips nested at-rule contents such as @supports around @media', () => {
    const css = '@supports (display: grid) { @media print { :root { --a: 1; } } } :root { --b: 2; }';
    expect(parseRoot(css)).toEqual({ '--b': '2' });
  });
});

describe('usesPair', () => {
  it('detects a rule that uses the pair', () => {
    expect(usesPair('.x { color: var(--ember); background: var(--surface); }', 'ember', 'surface')).toBe(true);
  });

  it('does not match border-color or separate rules', () => {
    expect(usesPair('.x { border-color: var(--ember); background: var(--surface); }', 'ember', 'surface')).toBe(false);
    expect(usesPair('.x { color: var(--ember); } .y { background: var(--surface); }', 'ember', 'surface')).toBe(false);
  });
});

describe('palette', () => {
  const root = parseRoot(themeCss);

  // Requirement 1.1
  it('has the six token values and a dark colour scheme', () => {
    expect(root['color-scheme']).toBe('dark');
    expect(root['--night']).toBe('#1b1410');
    expect(root['--surface']).toBe('#2a1f19');
    expect(root['--wax']).toBe('#f3e6c9');
    expect(root['--flame']).toBe('#ffb547');
    expect(root['--ember']).toBe('#e2574c');
    expect(root['--muted']).toBe('#b8a994');
  });

  // Requirement 1.2
  const PAIRS: ReadonlyArray<readonly [string, string, 'text' | 'ui']> = [
    ['wax', 'night', 'text'],
    ['wax', 'surface', 'text'],
    ['flame', 'night', 'ui'],
    ['flame', 'surface', 'ui'],
    ['night', 'flame', 'text'],
    ['ember', 'night', 'text'],
    ['night', 'ember', 'text'],
    ['muted', 'night', 'text'],
    ['muted', 'surface', 'text'],
  ];

  it.each(PAIRS)('%s on %s meets its minimum (%s)', (fg, bg, kind) => {
    const ratio = contrast(root[`--${fg}`]!, root[`--${bg}`]!);
    expect(ratio).toBeGreaterThanOrEqual(kind === 'text' ? 4.5 : 3);
  });

  // Requirement 1.3
  const NOT_USED_FOR_TEXT: ReadonlyArray<readonly [string, string]> = [
    ['ember', 'surface'],
    ['wax', 'ember'],
  ];

  it.each(NOT_USED_FOR_TEXT)('%s on %s fails 4.5 and base.css never uses it as text', (fg, bg) => {
    expect(contrast(root[`--${fg}`]!, root[`--${bg}`]!)).toBeLessThan(4.5);
    expect(usesPair(baseCss, fg, bg)).toBe(false);
  });
});
