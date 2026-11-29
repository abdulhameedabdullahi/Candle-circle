import { describe, expect, it } from 'vitest';
import { contributionErrorText, createErrorText } from './messages';

const GENERIC = 'Something went wrong. Nothing was lost. Tap Try again.';

describe('createErrorText (4.4)', () => {
  it.each([
    ['INVALID_NAME', 'Please type a name.'],
    ['INVALID_AMOUNT', 'That amount looks spooky. Use digits only, like 5000.'],
    ['TOO_FEW_MEMBERS', 'A circle needs at least 2 people.'],
    ['TOO_MANY_MEMBERS', 'That is a big circle! Keep it to 30 people or fewer.'],
    [
      'DUPLICATE_MEMBER',
      'Two people share the same name. Add a letter to tell them apart.',
    ],
    ['STORAGE_FAILED', GENERIC],
    ['', GENERIC],
  ])('%s', (code, text) => {
    expect(createErrorText(code)).toBe(text);
  });
});

describe('contributionErrorText (6.4)', () => {
  it('overpayment names the member and the amount owed', () => {
    expect(contributionErrorText('OVERPAYMENT', 'Ada', '₦1,500')).toBe(
      'That is more than Ada owes this round. The most you can add is ₦1,500.',
    );
  });

  it('invalid amount uses the 4.4 text', () => {
    expect(contributionErrorText('INVALID_AMOUNT', 'Ada', '₦1,500')).toBe(
      'That amount looks spooky. Use digits only, like 5000.',
    );
  });

  it('other codes use the generic text', () => {
    expect(contributionErrorText('ROUND_CLOSED', 'Ada', '₦1,500')).toBe(GENERIC);
  });
});
