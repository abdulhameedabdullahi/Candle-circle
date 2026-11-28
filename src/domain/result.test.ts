import { describe, expect, it } from 'vitest';
import { err, ok, type Result } from './result';

describe('Result helpers', () => {
  it('ok wraps a value', () => {
    expect(ok(5)).toEqual({ ok: true, value: 5 });
  });

  it('err wraps a code and message', () => {
    expect(err('BAD', 'Something is off')).toEqual({
      ok: false,
      error: { code: 'BAD', message: 'Something is off' },
    });
  });

  it('narrows on ok', () => {
    const r: Result<number> = ok(1);
    expect(r.ok ? r.value : -1).toBe(1);
    const e: Result<number> = err('X', 'no');
    expect(e.ok ? 0 : e.error.code).toBe('X');
  });
});