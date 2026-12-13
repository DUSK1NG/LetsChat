import { useSyncExternalStore } from 'react';

import { scentSnapshot, subscribeScent } from './lastMessageScent';

/** Last line of a conversation, kept in sync across the sidebar rows. */
export function useMessageScent(key: string): string | undefined {
  const snapshot = useSyncExternalStore(subscribeScent, scentSnapshot, scentSnapshot);
  return snapshot.get(key);
}
