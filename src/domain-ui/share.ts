/** What the share step needs from the browser. Injected so it can be tested. */
export type ShareEnv = {
  share?: (data: { text: string }) => Promise<void>;
  online: boolean;
  openUrl: (url: string) => void;
  copy?: (text: string) => Promise<void>;
};

export type ShareOutcome =
  | { kind: 'shared' }
  | { kind: 'cancelled' }
  | { kind: 'opened' }
  | { kind: 'copied' }
  | { kind: 'manual' };

export const COPIED_TEXT = 'Copied. Paste it in WhatsApp.';
export const MANUAL_SHARE_TEXT = 'Could not share. Select the message below and copy it.';

function isAbort(error: unknown): boolean {
  return typeof error === 'object' && error !== null && (error as { name?: unknown }).name === 'AbortError';
}

/**
 * Share, then WhatsApp link if online, then clipboard, then manual copy.
 * Never throws: a throwing or rejecting step falls to the next one.
 */
export async function deliverShare(text: string, env: ShareEnv): Promise<ShareOutcome> {
  try {
    const share = env.share;
    if (typeof share === 'function') {
      try {
        await share({ text });
        return { kind: 'shared' };
      } catch (error) {
        if (isAbort(error)) return { kind: 'cancelled' };
      }
    }
  } catch {
    // fall through
  }
  try {
    if (env.online) {
      env.openUrl('https://wa.me/?text=' + encodeURIComponent(text));
      return { kind: 'opened' };
    }
  } catch {
    // fall through
  }
  try {
    const copy = env.copy;
    if (typeof copy === 'function') {
      await copy(text);
      return { kind: 'copied' };
    }
  } catch {
    // fall through
  }
  return { kind: 'manual' };
}
