export const GENERIC_ERROR_TEXT = 'Something went wrong. Nothing was lost. Tap Try again.';

const INVALID_AMOUNT_TEXT = 'That amount looks spooky. Use digits only, like 5000.';

/** Text for an error from creating a circle (requirement 4.4). Any other code gives the generic text. */
export function createErrorText(code: string): string {
  switch (code) {
    case 'INVALID_NAME':
      return 'Please type a name.';
    case 'INVALID_AMOUNT':
      return INVALID_AMOUNT_TEXT;
    case 'TOO_FEW_MEMBERS':
      return 'A circle needs at least 2 people.';
    case 'TOO_MANY_MEMBERS':
      return 'That is a big circle! Keep it to 30 people or fewer.';
    case 'DUPLICATE_MEMBER':
      return 'Two people share the same name. Add a letter to tell them apart.';
    default:
      return GENERIC_ERROR_TEXT;
  }
}

/** Text for an error from restoring a backup (requirement 9.2). Any other code gives the generic text. */
export function restoreErrorText(code: string): string {
  switch (code) {
    case 'INVALID_BACKUP':
      return 'That file does not look like a Candle Circle backup.';
    case 'UNSUPPORTED_VERSION':
      return 'That backup is from a newer version of the app.';
    case 'FILE_TOO_LARGE':
      return 'That file is too big to be a backup.';
    default:
      return GENERIC_ERROR_TEXT;
  }
}

/**
 * Text for an error from recording a payment (requirement 6.4).
 * `owedText` is the amount the member still owes, already formatted (for example "₦1,500").
 */
export function contributionErrorText(code: string, name: string, owedText: string): string {
  switch (code) {
    case 'OVERPAYMENT':
      return `That is more than ${name} owes this round. The most you can add is ${owedText}.`;
    case 'INVALID_AMOUNT':
      return INVALID_AMOUNT_TEXT;
    default:
      return GENERIC_ERROR_TEXT;
  }
}
