import type { Circle, Ledger } from '../domain/circle';
import { saveCircle, saveLedger, type StorageResult } from '../storage';

export type SaveStatus = 'saved' | 'failed' | 'unavailable';

export const SAVED_TEXT = 'Saved on this phone.';
export const SAVE_FAILED_TEXT =
  'Could not save. Your last change is still on screen. Tap Try again.';
export const SAVE_UNAVAILABLE_TEXT =
  'Saving is switched off in this browser. Your changes will be lost when you close it.';

function toStatus(result: StorageResult<void>): SaveStatus | null {
  if (result.ok) return null;
  return result.error.code === 'STORAGE_UNAVAILABLE' ? 'unavailable' : 'failed';
}

/**
 * Saves the ledger, and the circle first when it is not stored yet.
 * Never throws. Maps STORAGE_UNAVAILABLE to 'unavailable' and any other error to 'failed'.
 */
export async function persist(
  circle: Circle,
  ledger: Ledger,
  circleStored: boolean,
): Promise<SaveStatus> {
  try {
    if (!circleStored) {
      const circleStatus = toStatus(await saveCircle(circle));
      if (circleStatus !== null) return circleStatus;
    }
    return toStatus(await saveLedger(ledger)) ?? 'saved';
  } catch {
    return 'failed';
  }
}
