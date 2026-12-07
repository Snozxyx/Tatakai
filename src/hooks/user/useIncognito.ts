import { useSyncExternalStore } from 'react';
import { isIncognitoEnabled, subscribeIncognito } from '@/lib/incognito';

export function useIncognito() {
  return useSyncExternalStore(subscribeIncognito, isIncognitoEnabled, () => false);
}
