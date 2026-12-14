import { useState } from 'react';

/**
 * Calls `reset` as soon as `key` changes, before anything is drawn for the
 * new key.
 *
 * Hidden tab routes (offer details, chats, forms) stay mounted, and opening
 * one again with another id keeps the old state. Without this the previous
 * offer or chat shows until the new one has loaded. Resetting state while
 * rendering is React's supported way to do this: React drops the output and
 * renders again with the cleared state before anything reaches the screen.
 */
export function useResetOnChange(key: unknown, reset: () => void) {
  const [shownKey, setShownKey] = useState(key);
  if (!Object.is(shownKey, key)) {
    setShownKey(key);
    reset();
  }
}
