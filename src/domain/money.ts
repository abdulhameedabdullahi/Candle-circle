import { err, ok, type Result } from './result';

declare const koboBrand: unique symbol;
/** Integer kobo. 100 kobo = 1 naira. Never a float. */
export type Kobo = number & { readonly [koboBrand]: true };

export const MAX_KOBO = 1_000_000_000;

export type MoneyErrorCode =
  | 'EMPTY'
  | 'INVALID_FORMAT'
  | 'NEGATIVE'
  | 'TOO_MANY_DECIMALS'
  | 'TOO_LARGE'
  | 'NOT_SAFE_INTEGER';

/** Wrap a whole number of kobo (0 to MAX_KOBO). */
export function koboFromInt(n: number): Result<Kobo, MoneyErrorCode> {
  if (!Number.isSafeInteger(n)) {
    return err('NOT_SAFE_INTEGER', 'Use a whole number of kobo.');
  }
  if (n < 0) return err('NEGATIVE', 'An amount cannot be below zero.');
  if (n > MAX_KOBO) return err('TOO_LARGE', 'That amount is too big for a circle.');
  return ok(n as Kobo);
}

const NAIRA_PATTERN = /^(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d*))?$/;

export function parseNairaToKobo(input: string): Result<Kobo, MoneyErrorCode> {
  let text = input.trim();
  if (text.startsWith('₦')) text = text.slice(1).trim();
  if (text === '') return err('EMPTY', 'Type an amount to go on.');
  if (text.startsWith('-')) return err('NEGATIVE', 'An amount cannot be below zero.');

  const match = NAIRA_PATTERN.exec(text);
  if (!match) {
    return err('INVALID_FORMAT', 'Use numbers only, like 1500 or 1,500.50.');
  }
  const whole = (match[1] ?? '').replaceAll(',', '');
  const fraction = match[2];
  if (fraction !== undefined && fraction.length === 0) {
    return err('INVALID_FORMAT', 'Add the kobo digits after the dot, or drop the dot.');
  }
  if (fraction !== undefined && fraction.length > 2) {
    return err('TOO_MANY_DECIMALS', 'Use at most 2 digits after the dot.');
  }
  const trimmedWhole = whole.replace(/^0+(?=\d)/, '');
  if (trimmedWhole.length > 10) return err('TOO_LARGE', 'That amount is too big for a circle.');

  const kobo = Number(trimmedWhole) * 100 + Number((fraction ?? '').padEnd(2, '0') || '0');
  return koboFromInt(kobo);
}

function groupThousands(digits: string): string {
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

export function formatKobo(k: Kobo): string {
  const naira = Math.floor(k / 100);
  const rest = k % 100;
  const base = `₦${groupThousands(String(naira))}`;
  return rest === 0 ? base : `${base}.${String(rest).padStart(2, '0')}`;
}

export function addKobo(a: Kobo, b: Kobo): Result<Kobo, MoneyErrorCode> {
  return koboFromSafeSum(a + b);
}

export function mulKobo(k: Kobo, times: number): Result<Kobo, MoneyErrorCode> {
  if (!Number.isSafeInteger(times) || times < 0) {
    return err('NOT_SAFE_INTEGER', 'Use a whole number of members or rounds.');
  }
  return koboFromSafeSum(k * times);
}

function koboFromSafeSum(n: number): Result<Kobo, MoneyErrorCode> {
  if (!Number.isSafeInteger(n)) {
    return err('NOT_SAFE_INTEGER', 'That total is too big to keep safely.');
  }
  if (n < 0) return err('NEGATIVE', 'An amount cannot be below zero.');
  return ok(n as Kobo);
}