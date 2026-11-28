import { describe, expect, it } from 'vitest';
import { deepFreeze, isDeepFrozen } from './freeze';

describe('deepFreeze', () => {
  it('freezes nested objects and arrays', () => {
    const value = deepFreeze({ a: [{ b: 1 }], c: { d: [1, 2] } });
    expect(isDeepFrozen(value)).toBe(true);
    expect(Object.isFrozen(value.a[0])).toBe(true);
    expect(() => {
      (value.c.d as number[]).push(3);
    }).toThrow();
  });

  it('returns primitives unchanged', () => {
    expect(deepFreeze(5)).toBe(5);
    expect(deepFreeze(null)).toBe(null);
  });

  it('reports an unfrozen child', () => {
    const inner = { x: 1 };
    const outer = Object.freeze({ inner });
    expect(isDeepFrozen(outer)).toBe(false);
  });
});
