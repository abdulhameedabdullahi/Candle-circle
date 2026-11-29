import type { SaveStatus } from '../domain-ui/saving';
import { SAVED_TEXT, SAVE_FAILED_TEXT, SAVE_UNAVAILABLE_TEXT } from '../domain-ui/saving';

export type StatusAreaProps = {
  /** Action line: the result of the last thing the user did. */
  notice: string | null;
  /** Save line: null until the first save. */
  saveStatus: SaveStatus | null;
  onRetry: () => void;
};

function saveText(status: SaveStatus | null): string | null {
  switch (status) {
    case 'saved':
      return SAVED_TEXT;
    case 'failed':
      return SAVE_FAILED_TEXT;
    case 'unavailable':
      return SAVE_UNAVAILABLE_TEXT;
    default:
      return null;
  }
}

/**
 * One persistent live region (always in the DOM) with an action line and a save line.
 * "Try again" sits beside the region, not inside it.
 */
export function StatusArea({ notice, saveStatus, onRetry }: StatusAreaProps) {
  const save = saveText(saveStatus);
  return (
    <div className="status-area">
      <div role="status">
        {notice !== null && <p>{notice}</p>}
        {save !== null && <p>{save}</p>}
      </div>
      {saveStatus === 'failed' && (
        <button type="button" onClick={onRetry}>
          Try again
        </button>
      )}
    </div>
  );
}
